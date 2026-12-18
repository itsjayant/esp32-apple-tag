FROM christld/macless-haystack:latest

ENV PORT=6176 \
    BINDING_ADDRESS=0.0.0.0 \
    LOGLEVEL=INFO \
    REQUIRE_ENDPOINT_AUTH=true \
    AUTO_UPDATE_REPO=false

WORKDIR /app

COPY entrypoint.sh /usr/local/bin/railway-entrypoint.sh
RUN chmod +x /usr/local/bin/railway-entrypoint.sh && \
    printf '#!/bin/sh\nset -eu\nexport PYTHONPATH=/app\nexec python -u -c "from endpoint.register import apple_cryptography; apple_cryptography.registerDevice()"\n' > /usr/local/bin/mh-register && \
    chmod +x /usr/local/bin/mh-register

# Mount a Railway Volume at /app/endpoint/data to persist config.ini, CoreADI.x86_64, macos-adi/, and auth_adi.json (or legacy auth.json)
RUN mkdir -p /app/endpoint/data

EXPOSE 6176

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
    CMD python -c "import os, urllib.request; urllib.request.urlopen('http://127.0.0.1:' + os.environ.get('PORT', '6176') + '/health', timeout=5)"

ENTRYPOINT ["/usr/local/bin/railway-entrypoint.sh"]
