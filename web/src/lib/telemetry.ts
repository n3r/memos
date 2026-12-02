import { Tiden } from "@tiden/telemetry-browser";

/**
 * Turns on Tiden error tracking in builds made with VITE_TIDEN_DSN. Builds without it send
 * nothing. Release and environment must match what the server and the deploy report.
 */
export const initTelemetry = () => {
  const dsn = import.meta.env.VITE_TIDEN_DSN;
  if (!dsn) {
    return;
  }

  try {
    Tiden.init({
      dsn,
      release: import.meta.env.VITE_TIDEN_RELEASE || undefined,
      environment: import.meta.env.VITE_TIDEN_ENVIRONMENT || undefined,
    });
  } catch {
    console.warn("Tiden error tracking is off: VITE_TIDEN_DSN is not a valid DSN");
  }
};
