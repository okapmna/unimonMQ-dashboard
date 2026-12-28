# UNIMONMQ Dashboard

A simple IoT dashboard for monitoring and controlling ESP32 egg incubators via MQTT, with PWA support for desktop and mobile.

## Features

- **Real-time Monitoring & Control**: Monitor temperature and humidity live, adjust targets, fan speed, and egg-turner servo (schedule or swing mode) over MQTT and Socket.IO.
- **Broker Validation**: Shows real MQTT broker connection status (Online or Offline with error details) on every incubator card and monitoring page.
- **Batch Presets & Day Counter**: Built-in presets (Chicken 21d, Duck 28d, Quail 17d), custom manual batch CRUD, and an incubation day counter with progress bar and estimated hatch date.
- **Camera Monitoring**: Capture and view egg photos from ESP32-S3 Cam or manual upload, with optional fertility analysis.
- **Web & PWA Notifications**: Alerts for out-of-range temperature/humidity, broker status changes, and incubation events, supported on Web, Desktop PWA, and Mobile PWA.
- **Multi-user & Auth**: Role-based device sharing (`owner`, `operator`, `viewer`), Remember Me login (`user_tokens`), and AES-256-GCM encrypted MQTT passwords.
- **Background Logger & Charts**: Records 5-minute sensor summaries (avg, median, high, low) to MariaDB with interactive history charts.

## Quick Start

### 1. Prerequisites
Install **Docker** and **Docker Compose**.

### 2. Configure Environment
```bash
cp app/.env.example app/.env
```
Make sure the database values in `app/.env` match `docker-compose.yml` (`DB_NAME=unimq_v2`).

### 3. Run the App

Development (hot reload):
```bash
docker compose watch
```

Production:
```bash
docker compose -f docker-compose.yml up -d --build
```

### 4. Database Setup
`database/unimq.sql` initializes the `unimq_v2` database automatically when the database volume is empty.

- **Default login**: `admin` / `admin123`
- **App URL**: `http://localhost:8180`
- **phpMyAdmin**: `http://localhost:8082` (`root` / `rootpassword`)

If you are upgrading from an older `db_data` volume, reset the volume to re-import cleanly:
```bash
docker compose down -v
docker compose up -d --build
```

### 5. View Logs
```bash
docker logs -f unimon_app
```

## Preview

<img width="1587" alt="Main Dashboard" src="preview/main_dashbboard.png" />
<img width="1587" alt="Add New Device" src="preview/add_new_dev.png" />
<img width="1587" alt="Incubator Preview" src="preview/incubator_preview.png" />

## Contributors

- TOBIAS DON BOSCO - [@tobiasdonb](https://github.com/tobiasdonb)
- Oka Pmna - [@okapmna](https://github.com/okapmna)
- IDA BAGUS WILLI PARMITA - [@WILIOP-666](https://github.com/WILIOP-666)
- Maria M - [@nmau080-eng](https://github.com/nmau080-eng)
- Doel_176 - [@doelCR7](https://github.com/doelCR7)
