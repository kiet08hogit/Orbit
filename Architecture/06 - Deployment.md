# Orbit Deployment

The web client is hosted on [Vercel](https://shopwithorbit.vercel.app). GitHub Actions validates the backend, web, and mobile projects. After successful CI on `main`, the backend workflow builds an ARM64 image, publishes it to Amazon ECR, and updates the Amazon ECS Express Gateway service.

Orbit uses Amazon RDS for PostgreSQL, Amazon ElastiCache for Redis, and Amazon S3 for uploads. Docker Compose provides a local PostgreSQL instance with pgvector for contributors.

See [CI/CD](../README.md#cicd) and [Getting Started](../README.md#getting-started).
