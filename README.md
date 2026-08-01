# Lumen LMS

基于 **MERN** 栈（MongoDB · Express 5 · React 19 · Node.js ≥ 20）的全栈学习管理系统。学生可浏览课程、观看课时、完成服务端评分测验并获取 PDF 证书；讲师通过草稿 → 审核 → 发布流程编排课程；管理员在统一控制台审核目录。

---

## ✨ 核心特性

- 🇨🇳 **全中文界面**：导航、落地页、认证、学习/授课/管理台与演示课程数据均为简体中文
- 🔒 **RBAC 三角色**：学员 / 讲师 / 管理员，带所有权与自我保护规则
- 📦 **课程全生命周期**：草稿 → 提交 → 审核 → 发布，管理员把关
- 🧪 **服务端评分测验**：学生端剥离正确答案，评分完全在服务端完成
- 📈 **进度与证书**：课时完成推动报名进度，100% 解锁 PDF 证书
- 🔐 **加固认证**：JWT 访问令牌 + 旋转刷新令牌、账户锁定、邮箱验证
- 🎨 **设计系统优先**：Tailwind v4 语义化 token、手写 UI 组件库、Framer Motion

---

## 📂 项目结构

```text
lms-mern-main/
├── client/                 # React 19 + Vite SPA
│   ├── Dockerfile          # 多阶段构建 + Nginx 静态托管
│   ├── nginx.conf          # SPA 回退 + /api 反向代理
│   └── src/
├── server/                 # Express 5 REST API
│   ├── Dockerfile
│   ├── docker-entrypoint.sh  # 等待 Mongo → 种子数据 → 启动 API
│   ├── seeders/
│   └── index.js
├── docker-compose.yml      # Mongo + Redis + 前后端一键编排
└── README.md
```

---

## 🚀 启动指引（Docker Desktop 一键启动）

项目已全面 Docker 化。请确保已安装 [Docker Desktop](https://www.docker.com/products/docker-desktop/)。

### 1. 本地执行编排构建

```bash
# 1. 切换至项目根目录
cd lms-mern-main

# 2. 一键编译与拉起服务（后台常驻）
docker-compose up -d --build
```

首次构建会拉取 Mongo / Redis / Node / Nginx 镜像并编译前后端，请耐心等待。

### 2. 访问应用

构建完成后，打开浏览器访问：

👉 [http://localhost:731](http://localhost:731)

| 服务 | 地址 |
| --- | --- |
| 前端（Web UI） | http://localhost:731 |
| API 健康检查 | http://localhost:731/api/health |
| Swagger 文档 | http://localhost:731/api-docs |

### 3. 可用的测试凭证

容器启动时会自动种子化测试账号与演示数据（幂等）。**登录 / 注册均为本地验证，不依赖 SMTP 或外部邮箱**——注册后立刻可用。

登录页也可一键填入以下账号：

| 角色 | 邮箱 | 密码 |
| --- | --- | --- |
| **管理员** | `admin@test.com` | `Admin1234` |
| **讲师** | `instructor@test.com` | `Teach1234` |
| **学员** | `student@test.com` | `Student123` |

也可在注册页自行创建新账号（无需邮箱验证）。

> 另有演示数据集账号（含课程报名进度）：`daniel.student@demo.local` / `DemoPass1234!`，讲师 `ada.instructor@demo.local` / `DemoPass1234!`。

### 4. 常用运维命令

```bash
# 查看日志
docker-compose logs -f

# 停止并移除容器（保留 Mongo 数据卷）
docker-compose down

# 停止并清空数据卷（彻底重置）
docker-compose down -v

# 重新构建并启动
docker-compose up -d --build
```

---

## 🛠 技术栈

### 前端

- React 19 · Vite 7 · React Router v7 · Tailwind CSS v4
- Axios · Framer Motion · react-i18next · jsPDF · lucide-react

### 后端

- Node.js 20 · Express 5 · Mongoose 9 · JWT · bcryptjs
- Helmet · express-rate-limit（Redis 共享） · Cloudinary · Nodemailer · Swagger

### 基础设施（Docker）

- MongoDB 7 · Redis 7 · Nginx（前端静态 + `/api` 反代）

---

## 📄 主要 API

全部挂载在 `/api` 下。交互式文档见 [Swagger UI](http://localhost:731/api-docs)。

| 方法 | 端点 | 说明 |
| --- | --- | --- |
| `POST` | `/api/auth/register` | 注册 |
| `POST` | `/api/auth/login` | 登录 |
| `POST` | `/api/auth/refresh` | 刷新访问令牌（HttpOnly Cookie） |
| `GET` | `/api/courses` | 已发布课程列表 |
| `POST` | `/api/enrollments` | 报名课程 |
| `POST` | `/api/lessons/:id/complete` | 标记课时完成 |
| `POST` | `/api/quizzes/:id/attempt` | 提交测验（服务端评分） |
| `GET` | `/api/admin/stats` | 平台统计（Admin） |

---

## 💻 本地开发（可选，非 Docker）

若需在宿主机直接跑开发模式：

```bash
cp server/.env.example server/.env
cp client/.env.example client/.env
# 编辑 .env：填入本地 MongoURI、JWT 密钥等

cd server && npm install && npm run seed:demo && npm run dev
cd client && npm install && npm run dev
```

- 前端：http://localhost:5173  
- 后端：http://localhost:5000  

---

## ⚠️ 注意事项

- Docker 编排默认使用开发模式配置，**无需** Cloudinary / SMTP 即可浏览、登录、学习演示课程；上传媒体与发信需自行配置对应环境变量。
- 界面与演示课程数据均为**简体中文**。若本地已有旧的英文种子数据，请执行 `docker-compose down -v` 后重新启动以重建中文演示数据。
- **登录 / 注册为本地验证**：不依赖 SMTP、Cloudinary 等外部服务即可完成注册登录；注册后账号立即可用。
- MongoDB 数据持久化在 Docker Volume `mongo_data` 中，`docker-compose down` 不会丢失数据。
- 前端 Nginx 已将 `/api` 反向代理到后端，解决跨域与刷新 Cookie 同站问题。
- 如遇构建失败，可清理后重试：

```bash
docker-compose down -v
docker-compose up -d --build
```

---

**版本说明**  
本仓库为演示 / 教学用途的定制版本。未经授权，请勿将本架构直接用于涉及真实金融流通的生产环境。
