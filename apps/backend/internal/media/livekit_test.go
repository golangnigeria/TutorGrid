package media

import (
	"context"
	"testing"
	"time"

	"github.com/livekit/protocol/auth"
	"github.com/livekit/protocol/livekit"
)

type stubRoomClient struct {
	lastCreate *livekit.CreateRoomRequest
	lastUpdate *livekit.UpdateParticipantRequest
	lastRemove *livekit.RoomParticipantIdentity
	lastDelete *livekit.DeleteRoomRequest
}

func (s *stubRoomClient) CreateRoom(_ context.Context, req *livekit.CreateRoomRequest) (*livekit.Room, error) {
	s.lastCreate = req
	return &livekit.Room{Name: req.Name}, nil
}

func (s *stubRoomClient) DeleteRoom(_ context.Context, req *livekit.DeleteRoomRequest) (*livekit.DeleteRoomResponse, error) {
	s.lastDelete = req
	return &livekit.DeleteRoomResponse{}, nil
}

func (s *stubRoomClient) UpdateParticipant(_ context.Context, req *livekit.UpdateParticipantRequest) (*livekit.ParticipantInfo, error) {
	s.lastUpdate = req
	return &livekit.ParticipantInfo{Identity: req.Identity}, nil
}

func (s *stubRoomClient) RemoveParticipant(_ context.Context, req *livekit.RoomParticipantIdentity) (*livekit.RemoveParticipantResponse, error) {
	s.lastRemove = req
	return &livekit.RemoveParticipantResponse{}, nil
}

func TestLiveKitTokenGrantsAndPermissionUpdates(t *testing.T) {
	const testKey = "APITESTKEY12345"
	const testSecret = "test_secret_at_least_32_characters_long_12345"

	adapter := NewLiveKitAdapter("wss://example.livekit.cloud", testKey, testSecret, nil)
	stub := &stubRoomClient{}
	adapter.SetRoomClient(stub)

	// 1. Default OD-05 learner grants: media disabled (canPublish = false, zero sources)
	resDisabled, err := adapter.MintParticipantToken("tg-room-1", "learner-1", "Maya", MediaPublishGrants{}, 10*time.Minute)
	if err != nil {
		t.Fatalf("mint disabled token: %v", err)
	}
	v, err := auth.ParseAPIToken(resDisabled.Token)
	if err != nil {
		t.Fatalf("parse token: %v", err)
	}
	claims, err := v.Verify(testSecret)
	if err != nil {
		t.Fatalf("verify token: %v", err)
	}
	if claims.Video.CanPublish == nil || *claims.Video.CanPublish {
		t.Fatalf("expected CanPublish=false for default learner (OD-05), got %v", claims.Video.CanPublish)
	}
	if len(claims.Video.CanPublishSources) != 0 {
		t.Fatalf("expected 0 publish sources for default learner, got %v", claims.Video.CanPublishSources)
	}

	// 2. Teacher grants mic + camera -> UpdateParticipant & minted token match
	grants := MediaPublishGrants{CanPublishAudio: true, CanPublishVideo: true}
	if err := adapter.UpdateParticipantPermissions(context.Background(), "tg-room-1", "learner-1", grants); err != nil {
		t.Fatalf("update participant: %v", err)
	}
	if stub.lastUpdate == nil || !stub.lastUpdate.Permission.CanPublish || len(stub.lastUpdate.Permission.CanPublishSources) != 2 {
		t.Fatalf("unexpected UpdateParticipant payload: %+v", stub.lastUpdate)
	}

	resEnabled, err := adapter.MintParticipantToken("tg-room-1", "learner-1", "Maya", grants, 10*time.Minute)
	if err != nil {
		t.Fatalf("mint enabled token: %v", err)
	}
	v2, _ := auth.ParseAPIToken(resEnabled.Token)
	claims2, err := v2.Verify(testSecret)
	if err != nil {
		t.Fatalf("verify enabled token: %v", err)
	}
	if claims2.Video.CanPublish == nil || !*claims2.Video.CanPublish || len(claims2.Video.CanPublishSources) != 2 {
		t.Fatalf("expected CanPublish=true + 2 sources, got %+v", claims2.Video)
	}
}
