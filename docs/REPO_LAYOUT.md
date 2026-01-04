# Repo Layout (canonical paths)

This repository contains multiple generations of the ERP stack. Use the
mapping below as the source of truth for collaboration.

## Active (current)

- backend-java/ : Java backend (Spring Boot) + DB migrations (primary).
- nexus-erp---scm-core/ : main frontend (React/Vite).
- docker/ : infra (postgres/redis/rabbitmq/java backend compose).
- docs/ : documentation and reference notes.
- start-scm-core-5173.bat : canonical UI launcher.

## Secondary / optional

- backend/ : Node/NestJS backend (separate stack, not the primary runtime now).
- frontend/ : legacy frontend (not used by nexus-erp---scm-core).

## Legacy root UI fragments (candidate to archive)

- components/, core/, domains/, plugins/, ui/
- App.tsx, types.ts, metadata.json

## Gradual normalization path

1. Keep paths but document what is active vs legacy (this file).
2. Update start scripts and docs to point at the active paths.
3. Move legacy folders into a legacy/ bucket after confirming no references.
