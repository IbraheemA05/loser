FROM nginx:alpine

ENV NGINX_ENVSUBST_FILTER='^(AUTH_SERVICE_HOSTPORT|SETTINGS_SERVICE_HOSTPORT|NOTIFICATION_SERVICE_HOSTPORT|UPLOAD_SERVICE_HOSTPORT)$'

COPY frontend/*.html /usr/share/nginx/html/
COPY frontend/css/ /usr/share/nginx/html/css/
COPY frontend/js/ /usr/share/nginx/html/js/
COPY frontend/nginx.conf /etc/nginx/templates/default.conf.template

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:80/health >/dev/null || exit 1
