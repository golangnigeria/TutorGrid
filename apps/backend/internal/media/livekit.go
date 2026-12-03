package media

import (
	"context"
	"errors"
	"fmt"
	"net/url"
	"strings"
	"time"

	"github.com/livekit/protocol/auth"
	"github.com/livekit/protocol/livekit"
	lksdk "github.com/livekit/server-sdk-go/v2"
	"github.com/rs/zerolog"
)

var (
	ErrMediaNotConfigured = errors.New("livekit media provider is not configured")
)

type MediaPublishGrants struct {
	CanPublishAudio  bool
	CanPublishVideo  bool
	CanPublishScreen bool
}

func (g MediaPublishGrants) CanPublishAny() bool {
	return g.CanPublishAudio || g.CanPublishVideo || g.CanPublishScreen
}

func (g MediaPublishGrants) AllowedSources() []livekit.TrackSource {
	sources := make([]livekit.TrackSource, 0, 4)
	if g.CanPublishAudio {
		sources = append(sources, livekit.TrackSource_MICROPHONE)
	}
	if g.CanPublishVideo {
		sources = append(sources, livekit.TrackSource_CAMERA)
	}
	if g.CanPublishScreen {
		sources = append(sources, livekit.TrackSource_SCREEN_SHARE, livekit.TrackSource_SCREEN_SHARE_AUDIO)
	}
	return sources
}

type MediaTokenResult struct {
	URL       string `json:"url"`
	RoomName  string `json:"room_name"`
	Identity  string `json:"identity"`
	Token     string `json:"token"`
	ExpiresAt int64  `json:"expires_at"`
}

// Adapter defines TutorGrid's vendor-isolated LiveKit media boundary (ADR 0001, ROADMAP Phase 4).
type Adapter interface {
	Enabled() bool
	WSURL() string
	EnsureRoom(ctx context.Context, roomName string, maxParticipants uint32) error
	DeleteRoom(ctx context.Context, roomName string) error
	UpdateParticipantPermissions(ctx context.Context, roomName, identity string, grants MediaPublishGrants) error
	RemoveParticipant(ctx context.Context, roomName, identity string) error
	MintParticipantToken(roomName, identity, displayName string, grants MediaPublishGrants, ttl time.Duration) (MediaTokenResult, error)
}

// RoomServiceClient abstracts LiveKit's RoomServiceClient for deterministic unit/handler testing alongside real LiveKit Cloud.
type RoomServiceClient interface {
	CreateRoom(ctx context.Context, req *livekit.CreateRoomRequest) (*livekit.Room, error)
	DeleteRoom(ctx context.Context, req *livekit.DeleteRoomRequest) (*livekit.DeleteRoomResponse, error)
	UpdateParticipant(ctx context.Context, req *livekit.UpdateParticipantRequest) (*livekit.ParticipantInfo, error)
	RemoveParticipant(ctx context.Context, req *livekit.RoomParticipantIdentity) (*livekit.RemoveParticipantResponse, error)
}

type LiveKitAdapter struct {
	wsURL      string
	httpURL    string
	apiKey     string
	apiSecret  string
	roomClient RoomServiceClient
	logger     *zerolog.Logger
}

func NewLiveKitAdapter(wsURL, apiKey, apiSecret string, logger *zerolog.Logger) *LiveKitAdapter {
	trimmedWS := strings.TrimSpace(wsURL)
	trimmedKey := strings.TrimSpace(apiKey)
	trimmedSecret := strings.TrimSpace(apiSecret)
	httpURL := toLiveKitHTTPURL(trimmedWS)

	var client RoomServiceClient
	if httpURL != "" && trimmedKey != "" && trimmedSecret != "" {
		client = lksdk.NewRoomServiceClient(httpURL, trimmedKey, trimmedSecret)
	}

	return &LiveKitAdapter{
		wsURL:      trimmedWS,
		httpURL:    httpURL,
		apiKey:     trimmedKey,
		apiSecret:  trimmedSecret,
		roomClient: client,
		logger:     logger,
	}
}

// SetRoomClient allows unit/integration tests to inject a deterministic RoomServiceClient double while still verifying real JWTs.
func (a *LiveKitAdapter) SetRoomClient(client RoomServiceClient) {
	a.roomClient = client
}

func (a *LiveKitAdapter) Enabled() bool {
	return a.wsURL != "" && a.apiKey != "" && a.apiSecret != ""
}

func (a *LiveKitAdapter) WSURL() string {
	return a.wsURL
}

func (a *LiveKitAdapter) EnsureRoom(ctx context.Context, roomName string, maxParticipants uint32) error {
	if !a.Enabled() || a.roomClient == nil {
		return ErrMediaNotConfigured
	}
	if maxParticipants == 0 {
		maxParticipants = 60
	}
	_, err := a.roomClient.CreateRoom(ctx, &livekit.CreateRoomRequest{
		Name:            roomName,
		EmptyTimeout:    600,
		MaxParticipants: maxParticipants,
	})
	if err != nil {
		return fmt.Errorf("livekit create room %s: %w", roomName, err)
	}
	return nil
}

func (a *LiveKitAdapter) DeleteRoom(ctx context.Context, roomName string) error {
	if !a.Enabled() || a.roomClient == nil {
		return nil
	}
	_, err := a.roomClient.DeleteRoom(ctx, &livekit.DeleteRoomRequest{Room: roomName})
	if err != nil && isLiveKitNotFound(err) {
		return nil
	}
	return err
}

func (a *LiveKitAdapter) UpdateParticipantPermissions(ctx context.Context, roomName, identity string, grants MediaPublishGrants) error {
	if !a.Enabled() || a.roomClient == nil {
		return ErrMediaNotConfigured
	}
	canPub := grants.CanPublishAny()
	_, err := a.roomClient.UpdateParticipant(ctx, &livekit.UpdateParticipantRequest{
		Room:     roomName,
		Identity: identity,
		Permission: &livekit.ParticipantPermission{
			CanSubscribe:      true,
			CanPublish:        canPub,
			CanPublishData:    true,
			CanPublishSources: grants.AllowedSources(),
		},
	})
	if err != nil {
		if isLiveKitNotFound(err) {
			// Participant has not joined the WebRTC room yet; next minted token carries the updated grants.
			return nil
		}
		return fmt.Errorf("livekit update participant %s: %w", identity, err)
	}
	return nil
}

func (a *LiveKitAdapter) RemoveParticipant(ctx context.Context, roomName, identity string) error {
	if !a.Enabled() || a.roomClient == nil {
		return nil
	}
	_, err := a.roomClient.RemoveParticipant(ctx, &livekit.RoomParticipantIdentity{
		Room:     roomName,
		Identity: identity,
	})
	if err != nil && isLiveKitNotFound(err) {
		return nil
	}
	return err
}

func (a *LiveKitAdapter) MintParticipantToken(
	roomName, identity, displayName string,
	grants MediaPublishGrants,
	ttl time.Duration,
) (MediaTokenResult, error) {
	if !a.Enabled() {
		return MediaTokenResult{}, ErrMediaNotConfigured
	}
	if ttl <= 0 {
		ttl = 15 * time.Minute
	}

	canPublish := grants.CanPublishAny()
	canSubscribe := true
	canPublishData := true

	at := auth.NewAccessToken(a.apiKey, a.apiSecret)
	grant := &auth.VideoGrant{
		RoomJoin:       true,
		Room:           roomName,
		CanPublish:     &canPublish,
		CanSubscribe:   &canSubscribe,
		CanPublishData: &canPublishData,
	}
	grant.SetCanPublishSources(grants.AllowedSources())
	at.SetVideoGrant(grant).
		SetIdentity(identity).
		SetName(displayName).
		SetValidFor(ttl)

	jwt, err := at.ToJWT()
	if err != nil {
		return MediaTokenResult{}, fmt.Errorf("mint livekit token: %w", err)
	}

	return MediaTokenResult{
		URL:       a.wsURL,
		RoomName:  roomName,
		Identity:  identity,
		Token:     jwt,
		ExpiresAt: time.Now().Add(ttl).Unix(),
	}, nil
}

func toLiveKitHTTPURL(raw string) string {
	if raw == "" {
		return ""
	}
	u, err := url.Parse(raw)
	if err != nil {
		return raw
	}
	switch strings.ToLower(u.Scheme) {
	case "wss":
		u.Scheme = "https"
	case "ws":
		u.Scheme = "http"
	}
	return u.String()
}

func isLiveKitNotFound(err error) bool {
	if err == nil {
		return false
	}
	msg := strings.ToLower(err.Error())
	return strings.Contains(msg, "not_found") || strings.Contains(msg, "not found") || strings.Contains(msg, "does not exist")
}
