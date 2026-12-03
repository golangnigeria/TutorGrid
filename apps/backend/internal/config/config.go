package config

import (
	"fmt"
	"net/url"
	"os"
	"strconv"
	"strings"

	"github.com/go-playground/validator/v10"
	"github.com/joho/godotenv"
	"github.com/knadh/koanf/providers/env"
	"github.com/knadh/koanf/v2"
	"github.com/rs/zerolog"
)

type Config struct {
	Primary       Primary              `koanf:"primary" validate:"required"`
	Server        ServerConfig         `koanf:"server" validate:"required"`
	Database      DatabaseConfig       `koanf:"database" validate:"required"`
	Auth          AuthConfig           `koanf:"auth" validate:"required"`
	Redis         RedisConfig          `koanf:"redis" validate:"required"`
	NATS          NATSConfig           `koanf:"nats" validate:"required"`
	Centrifugo    CentrifugoConfig     `koanf:"centrifugo"`
	LiveKit       LiveKitConfig        `koanf:"livekit"`
	Storage       StorageConfig        `koanf:"storage" validate:"required"`
	Scanner       ScannerConfig        `koanf:"scanner"`
	Admin         AdminConfig          `koanf:"admin"`
	Billing       BillingConfig        `koanf:"billing"`
	Integration   IntegrationConfig    `koanf:"integration" validate:"required"`
	Observability *ObservabilityConfig `koanf:"observability"`
}

type Primary struct {
	Env string `koanf:"env" validate:"required"`
}

type ServerConfig struct {
	Port               string   `koanf:"port" validate:"required"`
	ReadTimeout        int      `koanf:"read_timeout" validate:"required"`
	WriteTimeout       int      `koanf:"write_timeout" validate:"required"`
	IdleTimeout        int      `koanf:"idle_timeout" validate:"required"`
	CORSAllowedOrigins []string `koanf:"cors_allowed_origins" validate:"required"`
}

type DatabaseConfig struct {
	Host            string `koanf:"host" validate:"required"`
	Port            int    `koanf:"port" validate:"required"`
	User            string `koanf:"user" validate:"required"`
	Password        string `koanf:"password"`
	Name            string `koanf:"name" validate:"required"`
	SSLMode         string `koanf:"ssl_mode" validate:"required"`
	MaxOpenConns    int    `koanf:"max_open_conns" validate:"required"`
	MaxIdleConns    int    `koanf:"max_idle_conns" validate:"required"`
	ConnMaxLifetime int    `koanf:"conn_max_lifetime" validate:"required"`
	ConnMaxIdleTime int    `koanf:"conn_max_idle_time" validate:"required"`
}

type RedisConfig struct {
	Address  string `koanf:"address" validate:"required"`
	Password string `koanf:"password"`
	TLS      bool   `koanf:"tls"`
}

type NATSConfig struct {
	URL   string `koanf:"url" validate:"required"`
	Token string `koanf:"token"`
}

// ScannerConfig configures the NATS JetStream malware-scanning gate (ADR 0009).
type ScannerConfig struct {
	Provider                string `koanf:"provider"` // "cloudmersive" | "disabled"
	CloudmersiveAPIKey      string `koanf:"cloudmersive_api_key"`
	EnforceLearnerCleanGate bool   `koanf:"enforce_learner_clean_gate"`
}

func (s ScannerConfig) Configured() bool {
	return strings.EqualFold(strings.TrimSpace(s.Provider), "cloudmersive") &&
		strings.TrimSpace(s.CloudmersiveAPIKey) != ""
}

func (s ScannerConfig) Validate(env string) error {
	isProdLike := strings.EqualFold(env, "production") || strings.EqualFold(env, "staging")
	prov := strings.ToLower(strings.TrimSpace(s.Provider))
	if prov != "" && prov != "cloudmersive" && prov != "disabled" {
		return fmt.Errorf("unsupported scanner provider %q (expected cloudmersive or disabled)", s.Provider)
	}
	if isProdLike {
		if prov != "cloudmersive" {
			return fmt.Errorf("scanner provider must be cloudmersive in %s (ADR 0009)", env)
		}
		if strings.TrimSpace(s.CloudmersiveAPIKey) == "" {
			return fmt.Errorf("TUTORGRID_SCANNER.CLOUDMERSIVE_API_KEY is required in %s", env)
		}
	}
	return nil
}

const (
	devCentrifugoAPIKey     = "tutorgrid_centrifugo_api_dev"
	devCentrifugoHMACSecret = "tutorgrid_centrifugo_hmac_secret_dev_key_32b"
)

type CentrifugoConfig struct {
	APIURL          string `koanf:"api_url"`
	WSURL           string `koanf:"ws_url"`
	APIKey          string `koanf:"api_key"`
	TokenHMACSecret string `koanf:"token_hmac_secret"`
}

func (c CentrifugoConfig) Validate(env string) error {
	if strings.EqualFold(env, "production") || strings.EqualFold(env, "staging") {
		if strings.TrimSpace(c.APIURL) == "" || strings.TrimSpace(c.WSURL) == "" {
			return fmt.Errorf("centrifugo api_url and ws_url are required in %s", env)
		}
		if strings.TrimSpace(c.APIKey) == "" || c.APIKey == devCentrifugoAPIKey {
			return fmt.Errorf("non-default centrifugo api_key is required in %s", env)
		}
		if len(strings.TrimSpace(c.TokenHMACSecret)) < 32 || c.TokenHMACSecret == devCentrifugoHMACSecret {
			return fmt.Errorf("non-default centrifugo token_hmac_secret (>= 32 chars) is required in %s", env)
		}
	}
	return nil
}

type LiveKitConfig struct {
	URL       string `koanf:"url"`
	APIKey    string `koanf:"api_key"`
	APISecret string `koanf:"api_secret"`
}

func (l LiveKitConfig) Configured() bool {
	return strings.TrimSpace(l.URL) != "" && strings.TrimSpace(l.APIKey) != "" && strings.TrimSpace(l.APISecret) != ""
}

func (l LiveKitConfig) Validate(env string) error {
	if strings.EqualFold(env, "production") || strings.EqualFold(env, "staging") || l.Configured() {
		u, err := url.Parse(strings.TrimSpace(l.URL))
		if err != nil || (u.Scheme != "wss" && u.Scheme != "ws") || strings.TrimSpace(u.Host) == "" {
			return fmt.Errorf("livekit url must use wss:// or ws:// (got %q)", l.URL)
		}
		if strings.TrimSpace(l.APIKey) == "" || strings.TrimSpace(l.APISecret) == "" {
			return fmt.Errorf("livekit api_key and api_secret are required")
		}
	}
	return nil
}

// StorageConfig configures TutorGrid's Backblaze B2 S3-compatible object storage (ADR 0003).
// Local MinIO, localhost, and non-HTTPS endpoints are rejected in all environments.
type StorageConfig struct {
	Endpoint        string `koanf:"endpoint" validate:"required,url"`
	Region          string `koanf:"region" validate:"required"`
	Bucket          string `koanf:"bucket" validate:"required"`
	AccessKeyID     string `koanf:"access_key_id" validate:"required"`
	SecretAccessKey string `koanf:"secret_access_key" validate:"required"`
	UsePathStyle    bool   `koanf:"use_path_style"`
}

// Validate enforces ADR 0003 Backblaze B2-only security rules across all environments.
func (s StorageConfig) Validate() error {
	raw := strings.TrimSpace(s.Endpoint)
	if raw == "" {
		return fmt.Errorf("storage endpoint is required")
	}
	parsed, err := url.Parse(raw)
	if err != nil {
		return fmt.Errorf("invalid storage endpoint URL: %w", err)
	}
	if !strings.EqualFold(parsed.Scheme, "https") {
		return fmt.Errorf("storage endpoint must use https:// (got %q); non-HTTPS/local endpoints are disallowed", parsed.Scheme)
	}
	host := strings.ToLower(strings.TrimSpace(parsed.Hostname()))
	if host == "" {
		return fmt.Errorf("storage endpoint hostname is required")
	}
	if host == "localhost" ||
		host == "127.0.0.1" ||
		host == "::1" ||
		host == "0.0.0.0" ||
		host == "minio" ||
		strings.Contains(host, "minio") ||
		strings.HasSuffix(host, ".local") ||
		strings.HasSuffix(host, ".localhost") {
		return fmt.Errorf("storage endpoint host %q is disallowed; TutorGrid uses Backblaze B2 exclusively (ADR 0003)", host)
	}
	if strings.TrimSpace(s.Region) == "" {
		return fmt.Errorf("storage region is required")
	}
	if strings.TrimSpace(s.Bucket) == "" {
		return fmt.Errorf("storage bucket is required")
	}
	if strings.TrimSpace(s.AccessKeyID) == "" || strings.TrimSpace(s.SecretAccessKey) == "" {
		return fmt.Errorf("storage access credentials are required")
	}
	return nil
}

type IntegrationConfig struct {
	ResendAPIKey    string `koanf:"resend_api_key" validate:"required"`
	FromEmail       string `koanf:"from_email" validate:"required,email"`
	FromName        string `koanf:"from_name" validate:"required"`
	ResendFromEmail string `koanf:"resend_from_email"`
	ResendFromName  string `koanf:"resend_from_name"`
}

// AdminConfig configures Platform Operator allowlist bootstrap and contact notifications (ADR 0010).
type AdminConfig struct {
	PlatformAdminEmails string `koanf:"platform_admin_emails"`
	ContactNotifyEmail  string `koanf:"contact_notify_email"`
}

// PlatformAdminEmailList parses comma/semicolon-separated platform admin emails normalized to lowercase.
func (a AdminConfig) PlatformAdminEmailList() []string {
	raw := strings.TrimSpace(a.PlatformAdminEmails)
	if raw == "" {
		return nil
	}
	parts := strings.FieldsFunc(raw, func(r rune) bool {
		return r == ',' || r == ';' || r == '\n' || r == '\r'
	})
	seen := make(map[string]struct{}, len(parts))
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		email := strings.ToLower(strings.TrimSpace(p))
		if email == "" || !strings.Contains(email, "@") {
			continue
		}
		if _, ok := seen[email]; ok {
			continue
		}
		seen[email] = struct{}{}
		out = append(out, email)
	}
	return out
}

// BillingConfig configures live Bachs.io checkout and webhook verification (ADR 0010).
type BillingConfig struct {
	BachsSecretKey     string `koanf:"bachs_secret_key"`
	BachsWebhookSecret string `koanf:"bachs_webhook_secret"`
	BachsAPIBaseURL    string `koanf:"bachs_api_base_url"`
}

func (b BillingConfig) Configured() bool {
	return strings.TrimSpace(b.BachsSecretKey) != ""
}

func (b BillingConfig) WebhookConfigured() bool {
	return strings.TrimSpace(b.BachsWebhookSecret) != ""
}

// ResolvedAPIBaseURL returns the explicit override or derives sandbox vs live base URL from the key prefix.
func (b BillingConfig) ResolvedAPIBaseURL() string {
	if override := strings.TrimRight(strings.TrimSpace(b.BachsAPIBaseURL), "/"); override != "" {
		return override
	}
	key := strings.TrimSpace(b.BachsSecretKey)
	if strings.HasPrefix(key, "sk_live_") {
		return "https://api.bachs.io"
	}
	return "https://sandbox-api.bachs.io"
}

func (b BillingConfig) Mode() string {
	key := strings.TrimSpace(b.BachsSecretKey)
	if key == "" {
		return "unconfigured"
	}
	if strings.HasPrefix(key, "sk_live_") {
		return "live"
	}
	return "sandbox"
}

// AuthConfig configures embedded Limen with Google and GitHub OAuth only (no email/password).
type AuthConfig struct {
	AppBaseURL         string `koanf:"app_base_url" validate:"required"`
	FrontendBaseURL    string `koanf:"frontend_base_url" validate:"required"`
	CookieDomain       string `koanf:"cookie_domain"`
	LimenSecret        string `koanf:"limen_secret" validate:"required,min=32"`
	GoogleClientID     string `koanf:"google_client_id" validate:"required"`
	GoogleClientSecret string `koanf:"google_client_secret" validate:"required"`
	GitHubClientID     string `koanf:"github_client_id" validate:"required"`
	GitHubClientSecret string `koanf:"github_client_secret" validate:"required"`
}

func (a AuthConfig) Validate(env string) error {
	if strings.EqualFold(env, "production") || strings.EqualFold(env, "staging") {
		if !strings.HasPrefix(strings.ToLower(strings.TrimSpace(a.AppBaseURL)), "https://") {
			return fmt.Errorf("auth app_base_url must use https:// in %s", env)
		}
		if !strings.HasPrefix(strings.ToLower(strings.TrimSpace(a.FrontendBaseURL)), "https://") {
			return fmt.Errorf("auth frontend_base_url must use https:// in %s", env)
		}
	}
	return nil
}

func LoadConfig() (*Config, error) {
	// Load root .env if present (never overrides already-set environment variables)
	_ = godotenv.Load(".env", "../../.env")

	logger := zerolog.New(zerolog.ConsoleWriter{Out: os.Stderr}).With().Timestamp().Logger()

	k := koanf.New(".")

	err := k.Load(env.Provider("TUTORGRID_", ".", func(s string) string {
		return strings.ToLower(strings.TrimPrefix(s, "TUTORGRID_"))
	}), nil)
	if err != nil {
		logger.Fatal().Err(err).Msg("could not load initial env variables")
	}

	// Pre-populate non-secret operational defaults before unmarshaling so partial
	// dotted env overrides (e.g. only NEW_RELIC.LICENSE_KEY) keep valid defaults.
	mainConfig := &Config{
		Primary: Primary{
			Env: "development",
		},
		Server: ServerConfig{
			Port:         "8080",
			ReadTimeout:  30,
			WriteTimeout: 30,
			IdleTimeout:  60,
		},
		Database: DatabaseConfig{
			SSLMode:         "disable",
			MaxOpenConns:    10,
			MaxIdleConns:    5,
			ConnMaxLifetime: 300,
			ConnMaxIdleTime: 300,
		},
		Redis: RedisConfig{
			Address: "localhost:6379",
		},
		NATS: NATSConfig{
			URL: "nats://localhost:4222",
		},
		Centrifugo: CentrifugoConfig{
			APIURL: "http://localhost:8000/api",
			WSURL:  "ws://localhost:8000/connection/websocket",
		},
		Storage: StorageConfig{
			UsePathStyle: true,
		},
		Integration: IntegrationConfig{
			FromEmail: "onboarding@resend.dev",
			FromName:  "TutorGrid Circle",
		},
		Observability: DefaultObservabilityConfig(),
	}

	err = k.Unmarshal("", mainConfig)
	if err != nil {
		logger.Fatal().Err(err).Msg("could not unmarshal main config")
	}

	applyFlatEnvCompatibility(mainConfig)

	mainConfig.Observability.ServiceName = "tutorgrid"
	mainConfig.Observability.Environment = mainConfig.Primary.Env

	validate := validator.New()

	err = validate.Struct(mainConfig)
	if err != nil {
		logger.Fatal().Err(err).Msg("config validation failed")
	}

	if err := mainConfig.Observability.Validate(); err != nil {
		logger.Fatal().Err(err).Msg("invalid observability config")
	}
	if err := mainConfig.Storage.Validate(); err != nil {
		logger.Fatal().Err(err).Msg("invalid storage config")
	}

	if strings.EqualFold(mainConfig.Primary.Env, "development") || strings.EqualFold(mainConfig.Primary.Env, "test") {
		if strings.TrimSpace(mainConfig.Centrifugo.APIKey) == "" {
			mainConfig.Centrifugo.APIKey = devCentrifugoAPIKey
		}
		if strings.TrimSpace(mainConfig.Centrifugo.TokenHMACSecret) == "" {
			mainConfig.Centrifugo.TokenHMACSecret = devCentrifugoHMACSecret
		}
	}
	if err := mainConfig.Centrifugo.Validate(mainConfig.Primary.Env); err != nil {
		logger.Fatal().Err(err).Msg("invalid centrifugo config")
	}
	if err := mainConfig.LiveKit.Validate(mainConfig.Primary.Env); err != nil {
		logger.Fatal().Err(err).Msg("invalid livekit config")
	}
	if err := mainConfig.Auth.Validate(mainConfig.Primary.Env); err != nil {
		logger.Fatal().Err(err).Msg("invalid auth config")
	}
	if err := mainConfig.Scanner.Validate(mainConfig.Primary.Env); err != nil {
		logger.Fatal().Err(err).Msg("invalid scanner config")
	}

	return mainConfig, nil
}

func applyFlatEnvCompatibility(cfg *Config) {
	if cfg.Integration.ResendFromEmail != "" {
		cfg.Integration.FromEmail = cfg.Integration.ResendFromEmail
	}
	if cfg.Integration.ResendFromName != "" {
		cfg.Integration.FromName = cfg.Integration.ResendFromName
	}
	if v := os.Getenv("TUTORGRID_NATS_URL"); v != "" && os.Getenv("TUTORGRID_NATS.URL") == "" {
		cfg.NATS.URL = v
	}
	if v := os.Getenv("TUTORGRID_STORAGE_ENDPOINT"); v != "" && os.Getenv("TUTORGRID_STORAGE.ENDPOINT") == "" {
		cfg.Storage.Endpoint = v
	}
	if v := os.Getenv("TUTORGRID_STORAGE_REGION"); v != "" && os.Getenv("TUTORGRID_STORAGE.REGION") == "" {
		cfg.Storage.Region = v
	}
	if v := os.Getenv("TUTORGRID_STORAGE_BUCKET"); v != "" && os.Getenv("TUTORGRID_STORAGE.BUCKET") == "" {
		cfg.Storage.Bucket = v
	}
	if v := os.Getenv("TUTORGRID_STORAGE_ACCESS_KEY_ID"); v != "" && os.Getenv("TUTORGRID_STORAGE.ACCESS_KEY_ID") == "" {
		cfg.Storage.AccessKeyID = v
	}
	if v := os.Getenv("TUTORGRID_STORAGE_SECRET_ACCESS_KEY"); v != "" && os.Getenv("TUTORGRID_STORAGE.SECRET_ACCESS_KEY") == "" {
		cfg.Storage.SecretAccessKey = v
	}
	if v := os.Getenv("TUTORGRID_APP_ENV"); v != "" && os.Getenv("TUTORGRID_PRIMARY.ENV") == "" {
		cfg.Primary.Env = v
	}
	if v := os.Getenv("TUTORGRID_HTTP_ADDR"); v != "" && os.Getenv("TUTORGRID_SERVER.PORT") == "" {
		cfg.Server.Port = strings.TrimPrefix(v, ":")
	}
	if v := os.Getenv("PORT"); v != "" && os.Getenv("TUTORGRID_SERVER.PORT") == "" {
		cfg.Server.Port = strings.TrimPrefix(v, ":")
	}
	if v := os.Getenv("TUTORGRID_REDIS_PASSWORD"); v != "" && cfg.Redis.Password == "" {
		cfg.Redis.Password = v
	}
	if v := os.Getenv("TUTORGRID_NATS_TOKEN"); v != "" && cfg.NATS.Token == "" {
		cfg.NATS.Token = v
	}
	if v := os.Getenv("TUTORGRID_COOKIE_DOMAIN"); v != "" && cfg.Auth.CookieDomain == "" {
		cfg.Auth.CookieDomain = v
	}
	if v := os.Getenv("TUTORGRID_CLOUDMERSIVE_API_KEY"); v != "" && cfg.Scanner.CloudmersiveAPIKey == "" {
		cfg.Scanner.CloudmersiveAPIKey = v
	}
	if cfg.Scanner.Provider == "" && cfg.Scanner.CloudmersiveAPIKey != "" {
		cfg.Scanner.Provider = "cloudmersive"
	}
	if (strings.EqualFold(cfg.Primary.Env, "production") || strings.EqualFold(cfg.Primary.Env, "staging")) &&
		os.Getenv("TUTORGRID_SCANNER.ENFORCE_LEARNER_CLEAN_GATE") == "" {
		cfg.Scanner.EnforceLearnerCleanGate = true
	}

	// Admin & Billing flat env compatibility
	if v := os.Getenv("TUTORGRID_PLATFORM_ADMIN_EMAILS"); v != "" && cfg.Admin.PlatformAdminEmails == "" {
		cfg.Admin.PlatformAdminEmails = v
	}
	if v := os.Getenv("TUTORGRID_CONTACT_NOTIFY_EMAIL"); v != "" && cfg.Admin.ContactNotifyEmail == "" {
		cfg.Admin.ContactNotifyEmail = v
	}
	if v := os.Getenv("TUTORGRID_BACHS_SECRET_KEY"); v != "" && cfg.Billing.BachsSecretKey == "" {
		cfg.Billing.BachsSecretKey = v
	}
	if v := os.Getenv("TUTORGRID_BACHS_WEBHOOK_SECRET"); v != "" && cfg.Billing.BachsWebhookSecret == "" {
		cfg.Billing.BachsWebhookSecret = v
	}
	if v := os.Getenv("TUTORGRID_BACHS_API_BASE_URL"); v != "" && cfg.Billing.BachsAPIBaseURL == "" {
		cfg.Billing.BachsAPIBaseURL = v
	}

	// LiveKit flat env compatibility
	if cfg.LiveKit.URL == "" {
		cfg.LiveKit.URL = os.Getenv("LIVEKIT_URL")
	}
	if cfg.LiveKit.APIKey == "" {
		cfg.LiveKit.APIKey = os.Getenv("LIVEKIT_API_KEY")
	}
	if cfg.LiveKit.APISecret == "" {
		cfg.LiveKit.APISecret = os.Getenv("LIVEKIT_API_SECRET")
	}

	// Auth flat env compatibility
	if cfg.Auth.AppBaseURL == "" {
		cfg.Auth.AppBaseURL = os.Getenv("TUTORGRID_APP_BASE_URL")
	}
	if cfg.Auth.FrontendBaseURL == "" {
		cfg.Auth.FrontendBaseURL = os.Getenv("TUTORGRID_FRONTEND_BASE_URL")
	}
	if cfg.Auth.LimenSecret == "" {
		cfg.Auth.LimenSecret = os.Getenv("TUTORGRID_LIMEN_SECRET")
	}
	if cfg.Auth.GoogleClientID == "" {
		cfg.Auth.GoogleClientID = os.Getenv("TUTORGRID_GOOGLE_CLIENT_ID")
	}
	if cfg.Auth.GoogleClientSecret == "" {
		cfg.Auth.GoogleClientSecret = os.Getenv("TUTORGRID_GOOGLE_CLIENT_SECRET")
	}
	if cfg.Auth.GitHubClientID == "" {
		cfg.Auth.GitHubClientID = os.Getenv("TUTORGRID_GITHUB_CLIENT_ID")
	}
	if cfg.Auth.GitHubClientSecret == "" {
		cfg.Auth.GitHubClientSecret = os.Getenv("TUTORGRID_GITHUB_CLIENT_SECRET")
	}

	if len(cfg.Server.CORSAllowedOrigins) == 0 && cfg.Auth.FrontendBaseURL != "" {
		cfg.Server.CORSAllowedOrigins = []string{cfg.Auth.FrontendBaseURL}
	}

	// Database URL flat compatibility
	if cfg.Database.Host == "" {
		if rawDSN := os.Getenv("TUTORGRID_DATABASE_URL"); rawDSN != "" {
			if u, err := url.Parse(rawDSN); err == nil {
				cfg.Database.Host = u.Hostname()
				if p, err := strconv.Atoi(u.Port()); err == nil && p > 0 {
					cfg.Database.Port = p
				} else {
					cfg.Database.Port = 5432
				}
				if u.User != nil {
					cfg.Database.User = u.User.Username()
					if pw, ok := u.User.Password(); ok {
						cfg.Database.Password = pw
					}
				}
				cfg.Database.Name = strings.TrimPrefix(u.Path, "/")
				if sslMode := u.Query().Get("sslmode"); sslMode != "" {
					cfg.Database.SSLMode = sslMode
				}
			}
		}
	}
}
