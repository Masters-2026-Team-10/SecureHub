# Render private service for RabbitMQ
FROM rabbitmq:3.13-management-alpine

# Enable required plugins
RUN rabbitmq-plugins enable --offline rabbitmq_management rabbitmq_prometheus

# Health check endpoint (management API)
HEALTHCHECK --interval=10s --timeout=5s --start-period=30s --retries=3 \
  CMD rabbitmq-diagnostics -q ping || exit 1

# Expose AMQP and management ports
EXPOSE 5672 15672

# Default command
CMD ["rabbitmq-server"]