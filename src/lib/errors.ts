// A deployment/configuration problem the operator must fix. Its message is safe to show:
// it names settings, never their values.
export class ConfigError extends Error {}
