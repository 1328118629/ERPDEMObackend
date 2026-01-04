# Docker Development Environment

This directory contains Docker Compose configuration for local development.

## Quick Start

### Start all services (PostgreSQL + Redis + RabbitMQ)

```bash
cd docker
docker-compose -f docker-compose.dev.yml up -d
```

### Stop all services

```bash
docker-compose -f docker-compose.dev.yml down
```

### View logs

```bash
docker-compose -f docker-compose.dev.yml logs -f
```

### Access Services

- **PostgreSQL**: `localhost:5432`
  - User: `erpuser`
  - Password: `erppassword`
  - Database: `erpdemo`

- **Redis**: `localhost:6379`

- **RabbitMQ Management UI**: http://localhost:15672
  - User: `erpuser`
  - Password: `erppassword`

## Notes

- Data is persisted in Docker volumes, so data survives container restarts
- To reset all data, run: `docker-compose -f docker-compose.dev.yml down -v`





























