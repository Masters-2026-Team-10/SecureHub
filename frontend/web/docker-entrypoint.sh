#!/bin/sh
set -eu

if [ -z "${API_PROXY_TARGET:-}" ]; then
    if [ -n "${API_PROXY_HOSTPORT:-}" ]; then
        API_PROXY_TARGET="http://${API_PROXY_HOSTPORT}/api/"
    else
        API_PROXY_TARGET="http://platform:8000/api/"
    fi
fi

export API_PROXY_TARGET

echo "API_PROXY_TARGET=$API_PROXY_TARGET"

envsubst '${API_PROXY_TARGET}' \
    < /etc/nginx/conf.d/default.conf.template \
    > /etc/nginx/conf.d/default.conf

echo "Generated nginx config:"
cat /etc/nginx/conf.d/default.conf

# Validate generated configuration before starting Nginx.
nginx -t

exec nginx -g 'daemon off;'