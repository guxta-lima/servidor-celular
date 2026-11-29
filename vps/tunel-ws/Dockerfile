# Rota reserva do túnel: SSH dentro de websocket (HTTPS/443) para redes que bloqueiam a porta 2222.
FROM alpine:3.20
RUN apk add --no-cache websocat
USER nobody
CMD ["websocat", "--binary", "-E", "ws-l:0.0.0.0:8080", "tcp:tunel-hub:2222"]
