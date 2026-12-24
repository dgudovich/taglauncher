import { mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
mkdirSync(new URL("../assets/", import.meta.url), { recursive: true });
mkdirSync(new URL("../build/swift-module-cache/", import.meta.url), { recursive: true });
execFileSync("/usr/bin/xcrun", [
  "swiftc", "-O", "-module-cache-path", `${root}/build/swift-module-cache`,
  `${root}/native/AppCatalog.swift`, "-o", `${root}/assets/app-catalog`,
], { stdio: "inherit" });
console.log("Built read-only native application catalog helper");
