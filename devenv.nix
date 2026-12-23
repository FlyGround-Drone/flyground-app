{ pkgs, ... }:
{
  packages = with pkgs; [ nodejs_22 git python3 gcc gnumake cmake pkg-config ];
  env.NEXT_TELEMETRY_DISABLED = "1";
  scripts.fg-install.exec = "npx --yes npm@11.6.0 ci && npm run upstream";
  scripts.fg-dev.exec = "npm run dev";
  scripts.fg-check.exec = "npm run check";
  enterTest = "npm run check";
}
