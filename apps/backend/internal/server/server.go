package server

import (
	"context"
	"crypto/tls"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/newrelic/go-agent/v3/integrations/nrredis-v9"
	"github.com/redis/go-redis/v9"
	"github.com/rs/zerolog"
	"github.com/tutorgrid/tutorgrid/internal/config"
	"github.com/tutorgrid/tutorgrid/internal/database"
	"github.com/tutorgrid/tutorgrid/internal/lib/job"
	loggerPkg "github.com/tutorgrid/tutorgrid/internal/logger"
	"github.com/tutorgrid/tutorgrid/internal/media"
	"github.com/tutorgrid/tutorgrid/internal/realtime"
)

type Server struct {
	Config        *config.Config
	Logger        *zerolog.Logger
	LoggerService *loggerPkg.LoggerService
	DB            *database.Database
	Redis         *redis.Client
	Centrifugo    *realtime.CentrifugoClient
	Media         media.Adapter
	httpServer    *http.Server
	Job           *job.JobService
}

func New(cfg *config.Config, logger *zerolog.Logger, loggerService *loggerPkg.LoggerService) (*Server, error) {
	db, err := database.New(cfg, logger, loggerService)
	if err != nil {
		return nil, fmt.Errorf("failed to initialize database: %w", err)
	}

	// Redis client with New Relic integration (supports password & TLS for production)
	redisOpts := &redis.Options{
		Addr:     cfg.Redis.Address,
		Password: cfg.Redis.Password,
	}
	if cfg.Redis.TLS {
		redisOpts.TLSConfig = &tls.Config{MinVersion: tls.VersionTLS12}
	}
	redisClient := redis.NewClient(redisOpts)

	// Add New Relic Redis hooks if available
	if loggerService != nil && loggerService.GetApplication() != nil {
		redisClient.AddHook(nrredis.NewHook(redisClient.Options()))
	}

	// Test Redis connection (fail-fast in staging/production)
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	if err := redisClient.Ping(ctx).Err(); err != nil {
		if strings.EqualFold(cfg.Primary.Env, "production") || strings.EqualFold(cfg.Primary.Env, "staging") {
			return nil, fmt.Errorf("failed to connect to Redis in %s: %w", cfg.Primary.Env, err)
		}
		logger.Error().Err(err).Msg("Failed to connect to Redis, continuing without Redis in development")
	}

	// Durable background job service (NATS JetStream — ADR 0006)
	jobService, err := job.NewJobService(logger, cfg)
	if err != nil {
		return nil, fmt.Errorf("failed to initialize NATS JetStream job service: %w", err)
	}
	jobService.InitHandlers(cfg, logger)

	// Start durable JetStream consumers
	if err := jobService.Start(); err != nil {
		jobService.Stop()
		return nil, err
	}

	centrifugoClient := realtime.NewCentrifugoClient(
		cfg.Centrifugo.APIURL,
		cfg.Centrifugo.WSURL,
		cfg.Centrifugo.APIKey,
		cfg.Centrifugo.TokenHMACSecret,
		logger,
	)

	livekitAdapter := media.NewLiveKitAdapter(
		cfg.LiveKit.URL,
		cfg.LiveKit.APIKey,
		cfg.LiveKit.APISecret,
		logger,
	)

	server := &Server{
		Config:        cfg,
		Logger:        logger,
		LoggerService: loggerService,
		DB:            db,
		Redis:         redisClient,
		Centrifugo:    centrifugoClient,
		Media:         livekitAdapter,
		Job:           jobService,
	}

	// Start metrics collection
	// Runtime metrics are automatically collected by New Relic Go agent

	return server, nil
}

func (s *Server) SetupHTTPServer(handler http.Handler) {
	s.httpServer = &http.Server{
		Addr:         ":" + s.Config.Server.Port,
		Handler:      handler,
		ReadTimeout:  time.Duration(s.Config.Server.ReadTimeout) * time.Second,
		WriteTimeout: time.Duration(s.Config.Server.WriteTimeout) * time.Second,
		IdleTimeout:  time.Duration(s.Config.Server.IdleTimeout) * time.Second,
	}
}

func (s *Server) Start() error {
	if s.httpServer == nil {
		return errors.New("HTTP server not initialized")
	}

	s.Logger.Info().
		Str("port", s.Config.Server.Port).
		Str("env", s.Config.Primary.Env).
		Msg("starting server")

	return s.httpServer.ListenAndServe()
}

func (s *Server) Shutdown(ctx context.Context) error {
	if err := s.httpServer.Shutdown(ctx); err != nil {
		return fmt.Errorf("failed to shutdown HTTP server: %w", err)
	}

	if err := s.DB.Close(); err != nil {
		return fmt.Errorf("failed to close database connection: %w", err)
	}

	if s.Job != nil {
		s.Job.Stop()
	}

	return nil
}
