# 🚀 ERP Demo 快速启动指南

## ✅ 前置检查清单

在开始之前，请确认你已经安装：

- ✅ **Node.js 18+** (推荐 20 LTS)
- ✅ **Docker Desktop** (已安装并运行)
- ✅ **Git** (可选，用于版本控制)

## 📦 第一步：启动 Docker 服务

```bash
# 进入 docker 目录
cd ERPDEMO/docker

# 启动所有服务 (PostgreSQL + Redis + RabbitMQ)
docker-compose -f docker-compose.dev.yml up -d

# 检查服务状态
docker-compose -f docker-compose.dev.yml ps
```

**预期输出：** 三个容器都应该显示 "Up" 状态

**服务访问地址：**
- PostgreSQL: `localhost:5432`
- Redis: `localhost:6379`
- RabbitMQ Management UI: http://localhost:15672 (用户名/密码: erpuser/erppassword)

---

## 🔧 第二步：安装依赖

### 后端依赖

```bash
cd ERPDEMO/backend
npm install
```

### 前端依赖

```bash
cd ERPDEMO/frontend
npm install
```

---

## 🗄️ 第三步：初始化数据库

```bash
cd ERPDEMO/backend

# 生成 Prisma Client
npm run prisma:generate

# 运行数据库迁移（创建表结构）
npm run prisma:migrate

# （可选）打开 Prisma Studio 查看数据库
npm run prisma:studio
```

**注意：** 如果 `prisma:migrate` 提示需要迁移名称，输入：`init`

---

## 🎯 第四步：启动开发服务器

### 启动后端（终端 1）

```bash
cd ERPDEMO/backend
npm run start:dev
```

**预期输出：**
```
Application is running on: http://localhost:4000
GraphQL Playground: http://localhost:4000/graphql
```

### 启动前端（终端 2）

```bash
cd ERPDEMO/frontend
npm run dev
```

**预期输出：**
```
VITE v5.x.x  ready in xxx ms
➜  Local:   http://localhost:3000/
```

---

## 🧪 第五步：验证系统运行

### 1. 检查后端健康状态

打开浏览器访问：http://localhost:4000/health

**预期响应：**
```json
{
  "status": "ok",
  "timestamp": "2025-12-25T...",
  "service": "erp-demo-backend"
}
```

### 2. 检查 GraphQL Playground

打开浏览器访问：http://localhost:4000/graphql

在左侧输入以下查询：

```graphql
query {
  orders {
    id
    orderNumber
    status
    totalAmount
  }
}
```

点击运行，应该返回空数组 `[]`（因为还没有数据）

### 3. 检查前端界面

打开浏览器访问：http://localhost:3000

应该看到 ERP Demo 的导航栏和 Dashboard 页面

---

## 🐛 常见问题排查

### 问题 1: Docker 容器无法启动

**解决方案：**
```bash
# 检查 Docker Desktop 是否运行
# 检查端口是否被占用
netstat -ano | findstr :5432
netstat -ano | findstr :6379
netstat -ano | findstr :5672

# 如果端口被占用，修改 docker-compose.dev.yml 中的端口映射
```

### 问题 2: 数据库连接失败

**检查：**
1. Docker 容器是否运行：`docker ps`
2. `.env` 文件中的 `DATABASE_URL` 是否正确
3. 数据库是否已创建：`docker exec -it erp-demo-postgres psql -U erpuser -d erpdemo`

### 问题 3: Prisma 迁移失败

**解决方案：**
```bash
# 重置数据库（⚠️ 会删除所有数据）
npm run prisma:migrate reset

# 或者手动创建迁移
npx prisma migrate dev --name init
```

### 问题 4: 前端无法连接后端

**检查：**
1. 后端是否在 `http://localhost:4000` 运行
2. `frontend/.env` 中的 `VITE_GRAPHQL_URL` 是否正确
3. 浏览器控制台是否有 CORS 错误

---

## 📝 下一步

- ✅ 系统已启动，可以开始开发
- 📚 查看 `README.md` 了解项目架构
- 🔍 查看 `docs/` 目录了解更多文档

---

## 🛑 停止服务

```bash
# 停止前端和后端（Ctrl+C）

# 停止 Docker 服务
cd ERPDEMO/docker
docker-compose -f docker-compose.dev.yml down

# 停止并删除数据（⚠️ 会删除所有数据）
docker-compose -f docker-compose.dev.yml down -v
```





























