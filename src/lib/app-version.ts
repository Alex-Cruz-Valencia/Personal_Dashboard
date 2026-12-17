import pkg from "../../package.json";

/**
 * The app's release version (`version` in package.json, e.g. "0.1.0"), read at build time. Import it only from
 * server code: the import bundles package.json. Shown in Settings → About & advanced; releases are in CHANGELOG.md.
 */
export const APP_VERSION: string = pkg.version;
