/** Where the test stack lives. Shell variables win over `.env` in compose. */
export const testStack = {
  project: 'social-feed-test',
  composeArgs: [
    '-p',
    'social-feed-test',
    '-f',
    'docker-compose.yml',
    '-f',
    'docker-compose.test.yml',
  ],
  env: {
    COMPOSE_PROJECT_NAME: 'social-feed-test',
    NGINX_PORT: '8180',
    PUBLIC_ORIGIN: 'http://127.0.0.1:8180',
    POSTGRES_HOST_PORT: '54421',
    REDIS_HOST_PORT: '63891',
    MINIO_HOST_PORT: '9200',
    EDGE_SUBNET: '172.31.251.0/24',
    BACKEND_SUBNET: '172.31.248.0/24',
  },
};
