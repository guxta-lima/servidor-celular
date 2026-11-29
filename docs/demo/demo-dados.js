// Dados FICTÍCIOS da demonstração do painel (gerados a partir do formato real das respostas, sem nada pessoal).
window.DEMO = {
 "status": {
  "ok": true,
  "cpu": 3.2,
  "nucleos": 4,
  "load": [
   3.09,
   3.38,
   3.37
  ],
  "mem": {
   "total": 1888252,
   "livre": 668948
  },
  "disco": {
   "total": 11700232192,
   "livre": 8413462528
  },
  "bateria": {
   "nivel": 100,
   "temp": 27.7,
   "estado": "Full"
  },
  "uptime": 9926,
  "ip": "192.168.0.94",
  "rede": {
   "ip": "192.168.0.94",
   "interface": "wlan0",
   "tipo": "Wi-Fi",
   "sinal_dbm": -71,
   "sinal": "fraco"
  },
  "tunel": {
   "modo": "direto",
   "on": true,
   "desde": 1795960533,
   "caiu": 0,
   "ultimo": null
  },
  "acesso": {
   "modo": "vps",
   "on": true,
   "detalhe": "direto",
   "caiu": 0,
   "ligado": true
  },
  "energia": {
   "fonte": "tomada",
   "limite": 15,
   "economia": false,
   "monitor": true
  },
  "alertas": 5,
  "dominio": "painel.meuservidor.com.br",
  "servicos": [
   {
    "id": "nginx",
    "nome": "Nginx",
    "desc": "servidor web",
    "on": true
   },
   {
    "id": "php",
    "nome": "PHP-FPM",
    "desc": "PHP 8.5.13",
    "on": true
   },
   {
    "id": "mariadb",
    "nome": "MariaDB",
    "desc": "banco de dados",
    "on": true
   },
   {
    "id": "tunel",
    "nome": "Túnel VPS",
    "desc": "acesso externo · rota principal (2222)",
    "on": true
   },
   {
    "id": "ssh",
    "nome": "SSH",
    "desc": "porta 8022",
    "on": true
   },
   {
    "id": "vnc",
    "nome": "Tela (VNC)",
    "desc": "droidVNC-NG :5900",
    "on": true
   }
  ],
  "hora": "2026-11-29T11:09:45-03:00"
 },
 "info": {
  "ok": true,
  "versoes": {
   "php": "8.5.13",
   "nginx": "1.31.10",
   "node": "v24.22.3",
   "java": "21.0.13.1",
   "mariadb": "13.1.2"
  },
  "aparelho": "Galaxy A5 2016 (SM-A510M) · Android 7.0"
 },
 "rede_info": {
  "ok": true,
  "modo": "confiaveis",
  "redes": [
   {
    "faixa": "192.168.0.0/24",
    "nome": "Casa",
    "criado": "2026-11-28T22:32:05-03:00"
   }
  ],
  "atual": {
   "ip": "192.168.0.94",
   "interface": "wlan0",
   "tipo": "Wi-Fi",
   "sinal_dbm": -75,
   "sinal": "fraco",
   "faixa": "192.168.0.0/24",
   "confiavel": true
  }
 },
 "acesso_info": {
  "ok": true,
  "modo": "vps",
  "estado": {
   "modo": "vps",
   "on": true,
   "detalhe": "direto",
   "caiu": 0,
   "ligado": true
  },
  "dominio": "painel.meuservidor.com.br",
  "local": {
   "ip": "192.168.0.94",
   "porta": 8090
  },
  "vps": {
   "host": "203.0.113.10",
   "porta": "2222",
   "usuario": "tunel",
   "caminho_ws": "_tunel-3f9a1c7e5b2d4a60",
   "chave_publica": "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIDemoDemoDemoDemoDemoDemoDemoDemoDemoDemo1 tunel-celular"
  },
  "cf": {
   "tem_token": false,
   "versao": "cloudflared version 2026.11.2 (built 2026.11.23-18:23 UTC)"
  }
 },
 "usuarios": {
  "ok": true,
  "usuarios": [
   {
    "user": "root",
    "papel": "admin",
    "ativo": true,
    "criado": "2026-11-28T20:03:53-03:00",
    "ultimo_login": "2026-11-29T11:09:43-03:00",
    "eu": true
   },
   {
    "user": "ana",
    "papel": "dev",
    "ativo": true,
    "criado": "2026-11-28T23:22:09-03:00",
    "ultimo_login": "2026-11-29T10:05:04-03:00",
    "eu": false
   },
   {
    "user": "professor",
    "papel": "leitura",
    "ativo": true,
    "criado": "2026-11-29T08:00:00-03:00",
    "ultimo_login": null,
    "eu": false
   }
  ],
  "papeis": {
   "admin": "Administrador",
   "dev": "Desenvolvedor",
   "leitura": "Somente leitura"
  }
 },
 "bancos": {
  "ok": true,
  "bancos": [
   {
    "nome": "api_spring",
    "kb": 224,
    "tabelas": 6
   },
   {
    "nome": "loja",
    "kb": 1840,
    "tabelas": 9
   },
   {
    "nome": "blog",
    "kb": 512,
    "tabelas": 5
   }
  ],
  "acesso": {
   "host": "127.0.0.1",
   "porta": 3306,
   "usuario": "dev"
  },
  "versao": "13.1.2-MariaDB"
 },
 "alertas": {
  "ok": true,
  "abertos": [
   {
    "nivel": "aviso",
    "titulo": "Wi-Fi fraco (-76 dBm)",
    "det": "Os sites ficam lentos e instáveis. Aproxime o celular do roteador ou use a rede de 5 GHz.",
    "chave": "wifi-fraco",
    "t": 1795961380,
    "visto": 1795961380,
    "id": "7a87d6358d"
   }
  ],
  "historico": [
   {
    "nivel": "aviso",
    "titulo": "Wi-Fi fraco (-76 dBm)",
    "det": "Os sites ficam lentos e instáveis. Aproxime o celular do roteador ou use a rede de 5 GHz.",
    "chave": "wifi-fraco",
    "t": 1795961380,
    "visto": 1795961380,
    "id": "7a87d6358d",
    "novo": true
   },
   {
    "nivel": "aviso",
    "titulo": "Wi-Fi fraco (-75 dBm)",
    "det": "Os sites ficam lentos e instáveis. Aproxime o celular do roteador ou use a rede de 5 GHz.",
    "chave": "wifi-fraco",
    "t": 1795961259,
    "visto": 1795961259,
    "id": "8423539b2d",
    "resolvido": 1795961319,
    "novo": true
   },
   {
    "chave": "ok:tunel",
    "nivel": "info",
    "titulo": "Resolvido: Túnel até a VPS desligado",
    "det": "",
    "t": 1795957445,
    "id": "d700b68fd7",
    "resolvido": 1795957445,
    "novo": true
   },
   {
    "nivel": "critico",
    "titulo": "Túnel até a VPS desligado",
    "det": "Já tentei religar há pouco.",
    "chave": "tunel",
    "t": 1795957384,
    "visto": 1795957384,
    "id": "939dc37623",
    "resolvido": 1795957445,
    "novo": true
   },
   {
    "chave": "ok:tunel",
    "nivel": "info",
    "titulo": "Resolvido: Túnel até a VPS desligado",
    "det": "",
    "t": 1795957021,
    "id": "64fdfe680e",
    "resolvido": 1795957021,
    "novo": true
   },
   {
    "nivel": "critico",
    "titulo": "Túnel até a VPS desligado",
    "det": "O vigia tentou religar sozinho às 09:56.",
    "chave": "tunel",
    "t": 1795956961,
    "visto": 1795956961,
    "id": "e578b9633b",
    "resolvido": 1795957021,
    "novo": true
   },
   {
    "nivel": "aviso",
    "titulo": "Wi-Fi fraco (-80 dBm)",
    "det": "Os sites ficam lentos e instáveis. Aproxime o celular do roteador ou use a rede de 5 GHz.",
    "chave": "wifi-fraco",
    "t": 1795953199,
    "visto": 1795953199,
    "id": "3e2902531b",
    "resolvido": 1795957384,
    "novo": true
   },
   {
    "nivel": "aviso",
    "titulo": "Fora da tomada (100%)",
    "det": "Reiniciar pelo painel não funciona na bateria. Abaixo de 15% o servidor desliga sozinho.",
    "chave": "bateria-fora",
    "t": 1795919304,
    "visto": 1795919304,
    "id": "84a0e88910",
    "resolvido": 1795951133,
    "novo": false
   },
   {
    "nivel": "aviso",
    "titulo": "Tela remota (droidVNC) fora do ar",
    "det": "Sem ela o painel não consegue reiniciar o celular.",
    "chave": "vnc",
    "t": 1795916454,
    "visto": 1795916454,
    "id": "c60d8b6ca7",
    "resolvido": 1795918441,
    "novo": false
   },
   {
    "chave": "ok:servico:mariadb",
    "nivel": "info",
    "titulo": "Resolvido: MariaDB (banco de dados) caiu",
    "det": "",
    "t": 1795916116,
    "id": "0e5da26dab",
    "resolvido": 1795916116,
    "novo": false
   },
   {
    "nivel": "critico",
    "titulo": "MariaDB (banco de dados) caiu",
    "det": "O vigia tentou religar sozinho às 22:35.",
    "chave": "servico:mariadb",
    "t": 1795916111,
    "visto": 1795916111,
    "id": "cbefde2c5f",
    "resolvido": 1795916116,
    "novo": false
   }
  ],
  "nao_lidos": 5,
  "ultima": 1795961380,
  "vigia": true
 },
 "alertas_seguranca": {
  "ok": true,
  "itens": [
   {
    "grupo": "painel",
    "nome": "Senha dos usuários do painel",
    "estado": "ok",
    "det": "Aviso de senha inicial desligado (AVISO_SENHA_INICIAL=0 no config.env)."
   },
   {
    "grupo": "painel",
    "nome": "Bloqueio de tentativas de login",
    "estado": "ok",
    "det": "5 erros seguidos bloqueiam o IP por 15 min (dobra a cada vez); bloqueio geral contra ataques de vários IPs."
   },
   {
    "grupo": "painel",
    "nome": "Sessão e cookies",
    "estado": "ok",
    "det": "Cookie HttpOnly + Secure + SameSite=Strict, token CSRF em toda alteração, sessões encerráveis."
   },
   {
    "grupo": "painel",
    "nome": "Tela remota pelo painel",
    "estado": "ok",
    "det": "Só administradores, e ainda pede a senha da tela."
   },
   {
    "grupo": "caminho",
    "nome": "HTTPS no domínio",
    "estado": "ok",
    "det": "Certificado automático (Caddy) + HSTS; ninguém no Wi-Fi consegue ler o que trafega."
   },
   {
    "grupo": "caminho",
    "nome": "Túnel celular → VPS",
    "estado": "ok",
    "det": "SSH com chave (rota 2222) ou SSH dentro de HTTPS (rota 443). A chave só publica portas: não alcança os outros sistemas da VPS."
   },
   {
    "grupo": "caminho",
    "nome": "Firewall da VPS",
    "estado": "ok",
    "det": "UFW nega tudo que entra, menos 22/80/443 (+2222 do túnel); fail2ban ativo; SSH da VPS só com chave."
   },
   {
    "grupo": "rede",
    "nome": "Firewall da rede local",
    "estado": "ok",
    "det": "Painel e sites só respondem nas redes confiáveis (Casa) e pelo domínio. Rede atual: confiável."
   },
   {
    "grupo": "rede",
    "nome": "Tela remota (droidVNC) na rede",
    "estado": "ok",
    "det": "Só aceita conexão de dentro do celular (o painel usa por dentro)."
   },
   {
    "grupo": "rede",
    "nome": "SSH do celular",
    "estado": "ok",
    "det": "Só aceita a chave do PC (senha desligada)."
   },
   {
    "grupo": "dados",
    "nome": "Banco de dados",
    "estado": "ok",
    "det": "Só escuta dentro do celular; sem usuário anônimo; root só pelo socket local; cada sistema com usuário próprio."
   },
   {
    "grupo": "dados",
    "nome": "Erros do PHP",
    "estado": "ok",
    "det": "Erros vão para o log, não aparecem na página (não vazam caminhos)."
   },
   {
    "grupo": "dados",
    "nome": "Links compartilhados",
    "estado": "atencao",
    "det": "1 link(s) ativo(s) abrem sites sem login. Remova os que não usa (gerenciar → compartilhar)."
   },
   {
    "grupo": "aparelho",
    "nome": "Sistema do celular",
    "estado": "atencao",
    "det": "Android 7.0, atualização de segurança de 2019-08-01 (sem atualizações da Samsung). Por isso nada do celular fica aberto direto: tudo passa pelo túnel e pelo nginx."
   },
   {
    "grupo": "aparelho",
    "nome": "Depuração USB",
    "estado": "atencao",
    "det": "Ligada (usamos para manutenção pelo cabo). Só é risco se alguém plugar o celular num computador estranho."
   }
  ],
  "resumo": {
   "ok": 12,
   "atencao": 3,
   "ruim": 0
  }
 },
 "servidor": {
  "ok": true,
  "aparelho": {
   "modelo": "Galaxy A5 2016 (SM-A510M)",
   "android": "7.0",
   "kernel": "3.10.61-12235036",
   "uptime": 9943,
   "ligado_desde": "2026-11-29T08:24:19-03:00",
   "load": [
    3.15,
    3.38,
    3.37
   ]
  },
  "cpu": {
   "nucleos": [
    {
     "id": 0,
     "online": true,
     "uso": 0,
     "mhz": 400,
     "max_mhz": 1600
    },
    {
     "id": 1,
     "online": true,
     "uso": 100,
     "mhz": 400,
     "max_mhz": 1600
    },
    {
     "id": 2,
     "online": true,
     "uso": 100,
     "mhz": 400,
     "max_mhz": 1600
    },
    {
     "id": 3,
     "online": true,
     "uso": 100,
     "mhz": 400,
     "max_mhz": 1600
    },
    {
     "id": 4,
     "online": false,
     "uso": null,
     "mhz": null,
     "max_mhz": null
    },
    {
     "id": 5,
     "online": false,
     "uso": null,
     "mhz": null,
     "max_mhz": null
    },
    {
     "id": 6,
     "online": false,
     "uso": null,
     "mhz": null,
     "max_mhz": null
    },
    {
     "id": 7,
     "online": false,
     "uso": null,
     "mhz": null,
     "max_mhz": null
    }
   ],
   "temps": [
    {
     "nome": "therm_zone0",
     "c": 34
    },
    {
     "nome": "therm_zone1",
     "c": 34
    }
   ]
  },
  "memoria": {
   "total": 1888252,
   "livre": 42580,
   "cache": 628572,
   "disponivel": 671152,
   "swap_total": 1572860,
   "swap_livre": 1360788
  },
  "disco": {
   "dados": {
    "total": 11426008,
    "usado": 3204628,
    "livre": 8216260
   },
   "sistema": {
    "total": 3011772,
    "usado": 2818000,
    "livre": 193772
   },
   "pastas": [
    {
     "nome": "Programas (Termux)",
     "kb": 996100
    },
    {
     "nome": "Sites",
     "kb": 50492
    },
    {
     "nome": "Bancos de dados",
     "kb": 160172
    },
    {
     "nome": "Logs",
     "kb": 1556
    },
    {
     "nome": "Repositórios git",
     "kb": 124
    },
    {
     "nome": "Deploys (GitHub)",
     "kb": 4
    },
    {
     "nome": "Painel",
     "kb": 1972
    }
   ],
   "calculado": "2026-11-29T11:10:00-03:00"
  },
  "bateria": {
   "nivel": 100,
   "temp": 27.7,
   "estado": "Full",
   "saude": "Good",
   "tensao": 4.22,
   "corrente_ma": -2,
   "tipo": "Li-ion",
   "carga": "N/A",
   "ciclos": 657
  },
  "rede": {
   "ip": "192.168.0.94",
   "rx_total": 5145220,
   "tx_total": 5084930,
   "rx_s": 0,
   "tx_s": 0
  },
  "portas": [
   {
    "porta": 3306,
    "desc": "MariaDB (só local)"
   },
   {
    "porta": 5800,
    "desc": "tela no navegador"
   },
   {
    "porta": 5900,
    "desc": "tela VNC"
   },
   {
    "porta": 8022,
    "desc": "SSH"
   },
   {
    "porta": 8081,
    "desc": "site api-spring"
   },
   {
    "porta": 8090,
    "desc": "painel"
   },
   {
    "porta": 9081,
    "desc": "app java api-spring"
   }
  ],
  "processos": [
   {
    "pid": 12250,
    "nome": "java",
    "mb": 181.7,
    "cmd": "java -Xmx384m -Xss512k -XX:+UseSerialGC -XX:TieredStopAtLevel=1 -XX:ReservedCodeCacheSize="
   },
   {
    "pid": 5243,
    "nome": "com.termux",
    "mb": 74.9,
    "cmd": "com.termux"
   },
   {
    "pid": 12153,
    "nome": "mariadbd",
    "mb": 64.6,
    "cmd": "/data/data/com.termux/files/usr/bin/mariadbd --basedir=/data/data/com.termux/files/usr --d"
   },
   {
    "pid": 17589,
    "nome": "php-fpm",
    "mb": 8.2,
    "cmd": "php-fpm: pool www"
   },
   {
    "pid": 12035,
    "nome": "php-fpm",
    "mb": 5.2,
    "cmd": "php-fpm: master process (/data/data/com.termux/files/usr/etc/php-fpm.conf)"
   },
   {
    "pid": 16432,
    "nome": "ssh",
    "mb": 5.1,
    "cmd": "ssh -N -i /data/data/com.termux/files/home/.ssh/tunel_vps -p 2222 -o BatchMode=yes -o Conn"
   },
   {
    "pid": 12046,
    "nome": "nginx",
    "mb": 4.2,
    "cmd": "nginx: master process nginx"
   },
   {
    "pid": 17333,
    "nome": "sshd-session",
    "mb": 3.8,
    "cmd": "/data/data/com.termux/files/usr/libexec/sshd-session -R"
   },
   {
    "pid": 17064,
    "nome": "sshd-session",
    "mb": 3.7,
    "cmd": "/data/data/com.termux/files/usr/libexec/sshd-session -R"
   },
   {
    "pid": 17265,
    "nome": "sshd-session",
    "mb": 3.7,
    "cmd": "/data/data/com.termux/files/usr/libexec/sshd-session -R"
   },
   {
    "pid": 17399,
    "nome": "sshd-session",
    "mb": 3.7,
    "cmd": "/data/data/com.termux/files/usr/libexec/sshd-session -R"
   },
   {
    "pid": 15847,
    "nome": "nginx",
    "mb": 2.8,
    "cmd": "nginx: worker process"
   },
   {
    "pid": 17072,
    "nome": "sshd-session",
    "mb": 2.2,
    "cmd": "/data/data/com.termux/files/usr/libexec/sshd-session -R"
   },
   {
    "pid": 17269,
    "nome": "sshd-session",
    "mb": 2.2,
    "cmd": "/data/data/com.termux/files/usr/libexec/sshd-session -R"
   },
   {
    "pid": 17338,
    "nome": "sshd-session",
    "mb": 2.2,
    "cmd": "/data/data/com.termux/files/usr/libexec/sshd-session -R"
   },
   {
    "pid": 17404,
    "nome": "sshd-session",
    "mb": 2.2,
    "cmd": "/data/data/com.termux/files/usr/libexec/sshd-session -R"
   },
   {
    "pid": 6321,
    "nome": "bash",
    "mb": 2.2,
    "cmd": "/data/data/com.termux/files/usr/bin/bash -l"
   },
   {
    "pid": 17588,
    "nome": "sleep",
    "mb": 2.1,
    "cmd": "sleep 60"
   },
   {
    "pid": 12184,
    "nome": "bash",
    "mb": 2,
    "cmd": "/data/data/com.termux/files/usr/bin/bash /data/data/com.termux/files/usr/bin/modo-bateria "
   },
   {
    "pid": 16424,
    "nome": "tunel-vps",
    "mb": 2,
    "cmd": "/data/data/com.termux/files/usr/bin/bash /data/data/com.termux/files/usr/bin/tunel-vps lac"
   }
  ]
 },
 "politica": {
  "ok": true,
  "min": 4,
  "proibidas": [],
  "usuarios_com_senha_proibida": []
 },
 "bloqueios": {
  "ok": true,
  "ips": [],
  "global_recentes": 3
 },
 "ips": {
  "ok": true,
  "ips": [],
  "meu_ip": "198.51.100.23"
 },
 "deploy_info": {
  "ok": true,
  "deploy": null,
  "sftp": {
   "host": "192.168.0.94",
   "fora_de_casa": "no PC: ssh a5-fora (passa pela VPS)",
   "porta": 8022,
   "usuario": "u0_a123",
   "pasta": "/data/data/com.termux/files/home/sites/api-spring"
  }
 },
 "arq_listar": {
  "ok": true,
  "dir": "",
  "itens": [
   {
    "nome": "logs",
    "dir": true,
    "kb": null,
    "mod": "2026-11-28T22:02:16-03:00",
    "texto": false
   },
   {
    "nome": "app.jar",
    "dir": false,
    "kb": 50442,
    "mod": "2026-11-28T22:02:16-03:00",
    "texto": false
   },
   {
    "nome": "app.pid",
    "dir": false,
    "kb": 1,
    "mod": "2026-11-29T09:56:03-03:00",
    "texto": false
   },
   {
    "nome": "java.env",
    "dir": false,
    "kb": 1,
    "mod": "2026-11-28T22:07:20-03:00",
    "texto": true
   }
  ]
 },
 "me": {
  "ok": true,
  "logado": true,
  "user": "root",
  "papel": "admin",
  "csrf": "demo",
  "senha_fraca": false
 },
 "mestre_info": {
  "ok": true,
  "login": "mestre@servidor.local",
  "senha": "Demo-Mestre-2026",
  "sistemas": {"api-spring": "api-spring", "loja": "loja", "portfolio": null, "blog": null},
  "sites": {
   "api-spring": {
    "tabela": "bombeiro",
    "coluna_login": "email",
    "senha": "BCrypt",
    "papel": "ADMINISTRADOR",
    "quando": "2026-11-28T22:20:19-03:00",
    "banco": "api-spring"
   }
  }
 },
 "sites": {
  "ok": true,
  "sites": [
   {
    "nome": "api-spring",
    "porta": 8081,
    "online": true,
    "kb": 50488,
    "arquivos": 4,
    "tipo": "java",
    "php": false,
    "java": {
     "jar": true,
     "rodando": true,
     "pronto": true,
     "mb": 182,
     "xmx": "384m",
     "porta_app": 9081,
     "jar_kb": 50442,
     "jar_data": "2026-11-28T22:02:16-03:00"
    },
    "git": null,
    "desc": "API Spring Boot de exemplo",
    "criado": "2026-11-28T22:01:26-03:00",
    "cor": null,
    "repo": null,
    "publico": "https://painel.meuservidor.com.br/api/"
   },
   {
    "nome": "loja",
    "porta": 8082,
    "online": true,
    "kb": 18432,
    "arquivos": 214,
    "tipo": "php",
    "php": true,
    "java": null,
    "git": {
     "hash": "a1b2c3d",
     "msg": "carrinho com frete",
     "quando": "2026-11-29T09:12:00-03:00"
    },
    "desc": "Loja virtual em PHP + MariaDB",
    "criado": "2026-11-20T14:02:00-03:00",
    "cor": null,
    "repo": {
     "url": "https://github.com/exemplo/loja",
     "branch": "main",
     "ultimo": {
      "ok": true,
      "t": "2026-11-29T09:12:30-03:00",
      "commit": "carrinho com frete"
     }
    },
    "publico": "https://painel.meuservidor.com.br/loja/"
   },
   {
    "nome": "portfolio",
    "porta": 8083,
    "online": true,
    "kb": 4210,
    "arquivos": 37,
    "tipo": "estatico",
    "php": false,
    "java": null,
    "git": null,
    "desc": "Portfólio pessoal (HTML/CSS)",
    "criado": "2026-11-22T10:30:00-03:00",
    "cor": null,
    "repo": null,
    "publico": "https://painel.meuservidor.com.br/portfolio/"
   },
   {
    "nome": "blog",
    "porta": 8084,
    "online": true,
    "kb": 9120,
    "arquivos": 88,
    "tipo": "php",
    "php": true,
    "java": null,
    "git": null,
    "desc": "Blog da turma",
    "criado": "2026-11-25T19:45:00-03:00",
    "cor": null,
    "repo": null,
    "publico": null
   }
  ]
 },
 "comp_listar": {
  "ok": true,
  "links": [
   {
    "token": "Xy7kQ2mNp4LwR8sTd3VbHg",
    "site": "api-spring",
    "url": "https://painel.meuservidor.com.br/c/Xy7kQ2mNp4LwR8sTd3VbHg/",
    "pagina": "https://painel.meuservidor.com.br/compartilhado.html?t=Xy7kQ2mNp4LwR8sTd3VbHg",
    "criado": "2026-11-28T22:16:03-03:00",
    "por": "root",
    "expira": 1796519763,
    "ativo": true,
    "senha": true,
    "baixar": true,
    "baixar_banco": false,
    "acessos": 42,
    "downloads": 3,
    "ultimo": "2026-11-29T09:59:54-03:00",
    "nota": "professor"
   }
  ],
  "publicos": [
   {
    "slug": "loja",
    "site": "loja",
    "url": "https://painel.meuservidor.com.br/loja/",
    "criado": "2026-11-29T10:47:46-03:00",
    "por": "root"
   }
  ]
 },
 "db_tabelas": {
  "ok": true,
  "tabelas": [
   {
    "nome": "categorias",
    "linhas": 8,
    "kb": 16,
    "motor": "InnoDB"
   },
   {
    "nome": "clientes",
    "linhas": 132,
    "kb": 96,
    "motor": "InnoDB"
   },
   {
    "nome": "pedidos",
    "linhas": 418,
    "kb": 240,
    "motor": "InnoDB"
   },
   {
    "nome": "pedido_itens",
    "linhas": 1290,
    "kb": 512,
    "motor": "InnoDB"
   },
   {
    "nome": "produtos",
    "linhas": 64,
    "kb": 128,
    "motor": "InnoDB"
   }
  ]
 },
 "db_dados": {
  "ok": true,
  "colunas": [
   {
    "nome": "id",
    "tipo": "int",
    "pk": true,
    "auto": true
   },
   {
    "nome": "nome",
    "tipo": "varchar"
   },
   {
    "nome": "preco",
    "tipo": "decimal"
   },
   {
    "nome": "estoque",
    "tipo": "int"
   }
  ],
  "pk": [
   "id"
  ],
  "linhas": [
   {
    "id": 1,
    "nome": "Camiseta preta",
    "preco": "59.90",
    "estoque": 34
   },
   {
    "id": 2,
    "nome": "Caneca dev",
    "preco": "39.00",
    "estoque": 12
   },
   {
    "id": 3,
    "nome": "Adesivos (kit)",
    "preco": "15.00",
    "estoque": 200
   },
   {
    "id": 4,
    "nome": "Moletom",
    "preco": "149.90",
    "estoque": 8
   },
   {
    "id": 5,
    "nome": "Boné",
    "preco": "49.90",
    "estoque": 21
   }
  ],
  "total": 5,
  "pagina": 1,
  "por_pagina": 50
 },
 "sessoes": {
  "ok": true,
  "sessoes": [
   {
    "id": "s1",
    "user": "root",
    "ip": "198.51.100.23",
    "navegador": "Chrome Windows",
    "inicio": "2026-11-29T09:00:00-03:00",
    "visto": "2026-11-29T11:10:00-03:00",
    "atual": true
   },
   {
    "id": "s2",
    "user": "root",
    "ip": "127.0.0.1",
    "navegador": "Chrome Android",
    "inicio": "2026-11-29T08:30:00-03:00",
    "visto": "2026-11-29T11:08:00-03:00",
    "atual": false
   },
   {
    "id": "s3",
    "user": "ana",
    "ip": "203.0.113.77",
    "navegador": "Firefox Linux",
    "inicio": "2026-11-29T10:00:00-03:00",
    "visto": "2026-11-29T10:40:00-03:00",
    "atual": false
   }
  ]
 },
 "acessos": {
  "ok": true,
  "acessos": [
   {
    "t": "2026-11-29T10:00:00-03:00",
    "user": "root",
    "ip": "198.51.100.23",
    "ua": "Chrome Windows",
    "ok": true,
    "motivo": ""
   },
   {
    "t": "2026-11-29T10:07:00-03:00",
    "user": "ana",
    "ip": "203.0.113.77",
    "ua": "Chrome Android",
    "ok": true,
    "motivo": ""
   },
   {
    "t": "2026-11-29T10:14:00-03:00",
    "user": "root",
    "ip": "127.0.0.1",
    "ua": "Firefox Linux",
    "ok": true,
    "motivo": ""
   },
   {
    "t": "2026-11-29T09:21:00-03:00",
    "user": "desconhecido",
    "ip": "192.0.2.200",
    "ua": "Safari iPhone",
    "ok": false,
    "motivo": "senha incorreta"
   },
   {
    "t": "2026-11-29T09:28:00-03:00",
    "user": "root",
    "ip": "198.51.100.23",
    "ua": "Chrome Windows",
    "ok": true,
    "motivo": ""
   },
   {
    "t": "2026-11-29T09:35:00-03:00",
    "user": "ana",
    "ip": "203.0.113.77",
    "ua": "Chrome Android",
    "ok": true,
    "motivo": ""
   },
   {
    "t": "2026-11-29T08:42:00-03:00",
    "user": "root",
    "ip": "127.0.0.1",
    "ua": "Firefox Linux",
    "ok": true,
    "motivo": ""
   },
   {
    "t": "2026-11-29T08:49:00-03:00",
    "user": "desconhecido",
    "ip": "192.0.2.200",
    "ua": "Safari iPhone",
    "ok": false,
    "motivo": "senha incorreta"
   },
   {
    "t": "2026-11-29T08:56:00-03:00",
    "user": "root",
    "ip": "198.51.100.23",
    "ua": "Chrome Windows",
    "ok": true,
    "motivo": ""
   },
   {
    "t": "2026-11-29T07:03:00-03:00",
    "user": "ana",
    "ip": "203.0.113.77",
    "ua": "Chrome Android",
    "ok": true,
    "motivo": ""
   },
   {
    "t": "2026-11-29T07:10:00-03:00",
    "user": "root",
    "ip": "127.0.0.1",
    "ua": "Firefox Linux",
    "ok": true,
    "motivo": ""
   },
   {
    "t": "2026-11-29T07:17:00-03:00",
    "user": "desconhecido",
    "ip": "192.0.2.200",
    "ua": "Safari iPhone",
    "ok": false,
    "motivo": "senha incorreta"
   },
   {
    "t": "2026-11-29T06:24:00-03:00",
    "user": "root",
    "ip": "198.51.100.23",
    "ua": "Chrome Windows",
    "ok": true,
    "motivo": ""
   },
   {
    "t": "2026-11-29T06:31:00-03:00",
    "user": "ana",
    "ip": "203.0.113.77",
    "ua": "Chrome Android",
    "ok": true,
    "motivo": ""
   }
  ]
 },
 "logs": {
  "ok": true,
  "texto": "198.51.100.46 - - [29/Nov/2026:10:00:00 -0300] \"GET /loja/produto/12 HTTP/1.1\" 200 27525 \"-\" \"Mozilla/5.0\"\n198.51.100.97 - - [29/Nov/2026:10:00:13 -0300] \"GET /loja/ HTTP/1.1\" 304 20343 \"-\" \"Mozilla/5.0\"\n198.51.100.203 - - [29/Nov/2026:10:01:26 -0300] \"GET /portfolio/ HTTP/1.1\" 200 4829 \"-\" \"Mozilla/5.0\"\n198.51.100.66 - - [29/Nov/2026:10:01:39 -0300] \"GET /blog/ HTTP/1.1\" 302 22180 \"-\" \"Mozilla/5.0\"\n198.51.100.110 - - [29/Nov/2026:10:02:52 -0300] \"GET /api-spring/login HTTP/1.1\" 304 11624 \"-\" \"Mozilla/5.0\"\n198.51.100.112 - - [29/Nov/2026:10:02:05 -0300] \"GET /blog/ HTTP/1.1\" 200 6147 \"-\" \"Mozilla/5.0\"\n198.51.100.17 - - [29/Nov/2026:10:03:18 -0300] \"GET /api?a=status HTTP/1.1\" 200 14576 \"-\" \"Mozilla/5.0\"\n198.51.100.129 - - [29/Nov/2026:10:03:31 -0300] \"GET /portfolio/ HTTP/1.1\" 304 10719 \"-\" \"Mozilla/5.0\"\n198.51.100.15 - - [29/Nov/2026:10:04:44 -0300] \"GET /loja/ HTTP/1.1\" 200 24604 \"-\" \"Mozilla/5.0\"\n198.51.100.154 - - [29/Nov/2026:10:04:57 -0300] \"GET /blog/ HTTP/1.1\" 302 4421 \"-\" \"Mozilla/5.0\"\n198.51.100.104 - - [29/Nov/2026:10:05:10 -0300] \"GET /loja/ HTTP/1.1\" 302 14080 \"-\" \"Mozilla/5.0\"\n198.51.100.125 - - [29/Nov/2026:10:05:23 -0300] \"GET /api-spring/login HTTP/1.1\" 200 1695 \"-\" \"Mozilla/5.0\"\n198.51.100.232 - - [29/Nov/2026:10:06:36 -0300] \"GET /blog/ HTTP/1.1\" 200 28994 \"-\" \"Mozilla/5.0\"\n198.51.100.57 - - [29/Nov/2026:10:06:49 -0300] \"GET /loja/ HTTP/1.1\" 304 4570 \"-\" \"Mozilla/5.0\"\n198.51.100.43 - - [29/Nov/2026:10:07:02 -0300] \"GET /loja/ HTTP/1.1\" 200 37830 \"-\" \"Mozilla/5.0\"\n198.51.100.68 - - [29/Nov/2026:10:07:15 -0300] \"GET /portfolio/ HTTP/1.1\" 200 35196 \"-\" \"Mozilla/5.0\"\n198.51.100.7 - - [29/Nov/2026:10:08:28 -0300] \"GET /blog/ HTTP/1.1\" 200 6420 \"-\" \"Mozilla/5.0\"\n198.51.100.70 - - [29/Nov/2026:10:08:41 -0300] \"GET /api-spring/login HTTP/1.1\" 200 13240 \"-\" \"Mozilla/5.0\"\n198.51.100.242 - - [29/Nov/2026:10:09:54 -0300] \"GET /loja/ HTTP/1.1\" 200 1635 \"-\" \"Mozilla/5.0\"\n198.51.100.104 - - [29/Nov/2026:10:09:07 -0300] \"GET /loja/produto/12 HTTP/1.1\" 302 6968 \"-\" \"Mozilla/5.0\"\n198.51.100.238 - - [29/Nov/2026:10:10:20 -0300] \"GET /blog/ HTTP/1.1\" 200 17671 \"-\" \"Mozilla/5.0\"\n198.51.100.54 - - [29/Nov/2026:10:10:33 -0300] \"GET /api-spring/login HTTP/1.1\" 304 34434 \"-\" \"Mozilla/5.0\"\n198.51.100.91 - - [29/Nov/2026:10:11:46 -0300] \"GET /api-spring/login HTTP/1.1\" 200 13814 \"-\" \"Mozilla/5.0\"\n198.51.100.133 - - [29/Nov/2026:10:11:59 -0300] \"GET /api?a=status HTTP/1.1\" 302 9065 \"-\" \"Mozilla/5.0\"\n198.51.100.6 - - [29/Nov/2026:10:12:12 -0300] \"GET /api?a=status HTTP/1.1\" 200 10592 \"-\" \"Mozilla/5.0\"\n198.51.100.35 - - [29/Nov/2026:10:12:25 -0300] \"GET /loja/ HTTP/1.1\" 200 1276 \"-\" \"Mozilla/5.0\"\n198.51.100.72 - - [29/Nov/2026:10:13:38 -0300] \"GET /api-spring/login HTTP/1.1\" 304 39784 \"-\" \"Mozilla/5.0\"\n198.51.100.64 - - [29/Nov/2026:10:13:51 -0300] \"GET /blog/ HTTP/1.1\" 304 37542 \"-\" \"Mozilla/5.0\"\n198.51.100.78 - - [29/Nov/2026:10:14:04 -0300] \"GET /portfolio/ HTTP/1.1\" 302 18806 \"-\" \"Mozilla/5.0\"\n198.51.100.86 - - [29/Nov/2026:10:14:17 -0300] \"GET /blog/ HTTP/1.1\" 302 31737 \"-\" \"Mozilla/5.0\"\n198.51.100.232 - - [29/Nov/2026:10:15:30 -0300] \"GET /loja/ HTTP/1.1\" 200 39885 \"-\" \"Mozilla/5.0\"\n198.51.100.221 - - [29/Nov/2026:10:15:43 -0300] \"GET /loja/produto/12 HTTP/1.1\" 200 25794 \"-\" \"Mozilla/5.0\"\n198.51.100.89 - - [29/Nov/2026:10:16:56 -0300] \"GET /loja/ HTTP/1.1\" 302 25263 \"-\" \"Mozilla/5.0\"\n198.51.100.248 - - [29/Nov/2026:10:16:09 -0300] \"GET /api-spring/login HTTP/1.1\" 304 3608 \"-\" \"Mozilla/5.0\"\n198.51.100.161 - - [29/Nov/2026:10:17:22 -0300] \"GET /api?a=status HTTP/1.1\" 200 27225 \"-\" \"Mozilla/5.0\"\n198.51.100.193 - - [29/Nov/2026:10:17:35 -0300] \"GET /loja/produto/12 HTTP/1.1\" 200 34239 \"-\" \"Mozilla/5.0\"\n198.51.100.221 - - [29/Nov/2026:10:18:48 -0300] \"GET /portfolio/ HTTP/1.1\" 302 19556 \"-\" \"Mozilla/5.0\"\n198.51.100.170 - - [29/Nov/2026:10:18:01 -0300] \"GET /api-spring/login HTTP/1.1\" 200 26346 \"-\" \"Mozilla/5.0\"\n198.51.100.179 - - [29/Nov/2026:10:19:14 -0300] \"GET /blog/ HTTP/1.1\" 200 17993 \"-\" \"Mozilla/5.0\"\n198.51.100.197 - - [29/Nov/2026:10:19:27 -0300] \"GET /blog/ HTTP/1.1\" 200 32170 \"-\" \"Mozilla/5.0\""
 }
};
