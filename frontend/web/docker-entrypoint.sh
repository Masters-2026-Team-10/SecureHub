#!/bin/sh
set -e

# Set default if not provided
export API_PROXY_TARGET=${API_PROXY_TARGET:-http://platform:8000}

echo "API_PROXY_TARGET=$API_PROXY_TARGET"

# Substitute env var in nginx template
envsubst '${API_PROXY_TARGET}' < /etc/nginx/conf.d/default.conf.template > /etc/nginx/conf.d/default.conf

echo "Generated nginx config:"
cat /etc/nginx/conf.d/default.conf

# Start nginx
exec nginx -g 'daemon off;'