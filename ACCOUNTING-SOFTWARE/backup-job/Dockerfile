FROM postgres:18-alpine
RUN apk add --no-cache aws-cli bash
COPY backup.sh /backup.sh
RUN sed -i -e 's/\r$//' /backup.sh && chmod +x /backup.sh
CMD ["/backup.sh"]
