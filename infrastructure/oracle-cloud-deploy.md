# Guia de Deploy — Oracle Cloud Always Free (Custo R$ 0,00)

Este projeto foi projetado para rodar 100% gratuito no plano **Oracle Cloud Free Tier** utilizando a cota Always Free:
* **Compute:** Instância Ampere A1 ARM (até 4 OCPUs e 24 GB de RAM) ou AMD Micro (1 OCPU, 1 GB RAM).
* **Armazenamento:** 200 GB de Block Volume persistente (gratuito) para o banco PostgreSQL e mídia local.
* **Rede:** 10 TB de tráfego de saída gratuito por mês.

---

### 1. Criando a Instância no Console da Oracle
1. Acesse o console da Oracle Cloud e navegue para **Compute > Instances > Create Instance**.
2. **Sistema Operacional:** Ubuntu 22.04 LTS ou Oracle Linux 9.
3. **Shape:**
   * Recomendado: **VM.Standard.A1.Flex** (ARM Ampere) com 2 OCPUs e 12 GB de RAM (Always Free).
4. **Boot Volume:** Defina o tamanho como **100 GB a 200 GB** (o Always Free dá direito a até 200 GB somados).
5. Faça o upload da sua chave SSH pública e crie a instância.

---

### 2. Preparando a VM (Apenas 1 vez)
Conecte-se via SSH:
```bash
ssh -i sua_chave.key ubuntu@IP_PUBLICO_DA_ORACLE
```

Instale o Docker e o Docker Compose:
```bash
sudo apt-get update
sudo apt-get install -y docker.io docker-compose-plugin git
sudo systemctl enable --now docker
sudo usermod -aG docker $USER
```

Crie os diretórios de persistência no disco de 200 GB:
```bash
sudo mkdir -p /data/aura_uploads /data/aura_pgdata
sudo chown -R 1000:1000 /data/aura_uploads /data/aura_pgdata
```

---

### 3. Deploy da Aplicação
Clone o repositório ou transfira os arquivos:
```bash
git clone <seu-repositorio> ~/aura-ecommerce
cd ~/aura-ecommerce/infrastructure
```

Suba o container com o banco e a aplicação:
```bash
docker compose up -d --build
```

Verifique se tudo está rodando:
```bash
docker compose ps
docker compose logs -f app
```

---

### 4. Configuração de Domínio e SSL Gratuito (Let's Encrypt)
Instale o Nginx e o Certbot na máquina:
```bash
sudo apt-get install -y nginx certbot python3-certbot-nginx
```

Configure o arquivo `/etc/nginx/sites-available/aura`:
```nginx
server {
    server_name sualoja.com.br www.sualoja.com.br;

    client_max_body_size 25M;

    # Arquivos de mídia (imagens de produtos salvas nos 200 GB da Oracle)
    location /uploads/ {
        alias /data/aura_uploads/;
        expires 365d;
        add_header Cache-Control "public, no-transform, immutable";
    }

    # API e Aplicação Full-Stack
    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Ative e gere o certificado SSL grátis:
```bash
sudo ln -s /etc/nginx/sites-available/aura /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
sudo certbot --nginx -d sualoja.com.br -d www.sualoja.com.br
```

Pronto! Sua loja estará operando em produção com HTTPS, banco PostgreSQL e 200 GB de armazenamento com **custo mensal zero**.
