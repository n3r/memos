package main

import (
	"log/slog"
	"os"

	tiden "github.com/qase-tms/tiden-telemetry-go"
)

// initTiden turns on Tiden error tracking when TIDEN_DSN is set. Without it nothing is sent, so
// tests and local development stay silent. The release defaults to the build's version, the value
// a deploy announces to Tiden; TIDEN_RELEASE overrides it, TIDEN_ENVIRONMENT names the environment.
func initTiden(version string) {
	dsn := os.Getenv("TIDEN_DSN")
	if dsn == "" {
		return
	}
	release := version
	if value := os.Getenv("TIDEN_RELEASE"); value != "" {
		release = value
	}
	if err := tiden.Init(tiden.Options{
		DSN:         dsn,
		Release:     release,
		Environment: os.Getenv("TIDEN_ENVIRONMENT"),
	}); err != nil {
		// The error can quote the DSN, so it is not logged.
		slog.Warn("Tiden error tracking is off: TIDEN_DSN is not a valid DSN")
		return
	}
	slog.Info("Tiden error tracking is on", slog.String("release", release), slog.String("environment", os.Getenv("TIDEN_ENVIRONMENT")))
}
