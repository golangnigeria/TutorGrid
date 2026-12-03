package main

import (
	"context"
	"flag"
	"fmt"
	"os"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	_ "github.com/joho/godotenv/autoload"
	"github.com/rs/zerolog"

	"github.com/tutorgrid/tutorgrid/internal/database"
	"github.com/tutorgrid/tutorgrid/internal/logger"
)

func main() {
	targetVersion := flag.Int("to", -1, "target migration version (-1 migrates to latest)")
	useTestDB := flag.Bool("test", false, "target TUTORGRID_TEST_DATABASE_MIGRATION_URL (must be a *_test database)")
	allowDowngrade := flag.Bool("allow-downgrade", false, "explicitly authorize destructive downgrade on a non-test database")
	flag.Parse()

	log := zerolog.New(logger.NewConsoleWriter(os.Stderr)).With().Timestamp().Str("component", "migrator").Logger()

	envVar := "TUTORGRID_DATABASE_MIGRATION_URL"
	if *useTestDB {
		envVar = "TUTORGRID_TEST_DATABASE_MIGRATION_URL"
	}

	dsn := strings.TrimSpace(os.Getenv(envVar))
	if dsn == "" {
		log.Fatal().Str("env", envVar).Msgf("%s is required", envVar)
	}

	cfg, err := pgx.ParseConfig(dsn)
	if err != nil {
		log.Fatal().Err(err).Str("env", envVar).Msg("failed to parse database migration DSN")
	}

	dbName := strings.TrimSpace(cfg.Database)
	isTestDB := strings.HasSuffix(strings.ToLower(dbName), "_test")
	if *useTestDB && !isTestDB {
		log.Fatal().
			Str("database", dbName).
			Msg("refusing -test migration run: target database name must end with _test")
	}

	log = log.With().Str("database", dbName).Logger()

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	conn, err := pgx.ConnectConfig(ctx, cfg)
	if err != nil {
		log.Fatal().Err(err).Msg("failed to connect to database for migrations")
	}
	defer conn.Close(ctx)

	if *targetVersion >= 0 {
		currentVersion, err := database.CurrentMigrationVersion(ctx, conn)
		if err != nil {
			log.Fatal().Err(err).Msg("failed to check current schema version before migrating")
		}
		if int32(*targetVersion) < currentVersion && !isTestDB && !*allowDowngrade {
			fmt.Fprintf(
				os.Stderr,
				"REFUSED: destructive migration downgrade (%d -> %d) on non-test database %q is blocked.\n"+
					"Run rollback/parity checks against the isolated test database with `-test` (TUTORGRID_TEST_DATABASE_MIGRATION_URL),\n"+
					"or pass `-allow-downgrade` only after explicit approval and backup.\n",
				currentVersion,
				*targetVersion,
				dbName,
			)
			os.Exit(1)
		}
	}

	if err := database.MigrateConnTo(ctx, &log, conn, int32(*targetVersion)); err != nil {
		fmt.Fprintf(os.Stderr, "migration failed: %v\n", err)
		os.Exit(1)
	}
}
