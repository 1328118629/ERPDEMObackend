# 🚀 启动前后端服务指南

## ✅ 当前状态

- ✅ Docker 服务运行中（PostgreSQL, Redis, RabbitMQ）
- ✅ 后端代码文件：27 个文件
- ✅ 前端代码文件：11 个文件
- ✅ 数据库表结构已创建
- ⚠️ 数据库连接配置需要修复

---

## 🎯 快速启动（推荐）

### 方法 1: 使用提供的启动脚本

```bash
# ✅ 推荐：启动 “Nexus SCM Core” + Backend（StateLog 可持久化 / 可联动）
# 终端1：后端
cd ERPDEMO/backend
npm run prisma:generate
npm run start:dev

# 终端2：前端（nexus-erp---scm-core）
cd ERPDEMO/nexus-erp---scm-core
npm run dev -- --host 0.0.0.0 --port 5173
```

### 方法 2: 使用 PowerShell 后台启动

```powershell
# 启动后端
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd D:\CS\ERPDEMO\backend; npm run start:dev"

# 启动前端
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd D:\CS\ERPDEMO\frontend; npm run dev"
```

---

## 🔍 验证服务运行

### 1. 检查后端服务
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

应该看到 GraphQL Playground 界面

### 3. 检查前端服务
打开浏览器访问：http://localhost:5173

应该看到 ERP Demo 的导航栏和 Dashboard 页面

---

## 🐛 常见问题

### 问题 1: 后端无法启动

**检查：**
1. 端口 4000 是否被占用：`netstat -ano | findstr :4000`
2. 数据库连接是否正常（虽然表已创建，但 Prisma 可能仍有连接问题）
3. 查看后端日志：检查终端输出

**解决方案：**
- 如果端口被占用，修改 `backend/.env` 中的 `PORT=4000` 为其他端口
- 如果数据库连接失败，后端仍可启动，但 GraphQL 查询会失败

### 问题 2: 前端无法启动

**检查：**
1. 端口 3000 是否被占用：`netstat -ano | findstr :3000`
2. 查看前端日志：检查终端输出

**解决方案：**
- 如果端口被占用，Vite 会自动使用下一个可用端口（如 3001）

### 问题 3: 前端无法连接后端

**检查：**
1. 后端是否在运行：访问 http://localhost:4000/health
2. `frontend/.env` 中的 `VITE_GRAPHQL_URL` 是否正确
3. 浏览器控制台是否有 CORS 错误

---

## 📋 服务访问地址

| 服务 | 地址 | 说明 |
|------|------|------|
| 前端界面 (Nexus) | http://localhost:5173 | nexus-erp---scm-core |
| 后端 API | http://localhost:4000 | NestJS 服务（含 REST: /api/state-logs） |
| GraphQL Playground | http://localhost:4000/graphql | GraphQL 查询界面 |
| 健康检查 | http://localhost:4000/health | 服务状态 |
| RabbitMQ 管理 | http://localhost:15672 | 用户名/密码: erpuser/erppassword |

---

## 🎨 前端功能

启动后可以访问以下页面：
- **Dashboard** (`/`) - 仪表板，显示统计信息
- **Orders** (`/orders`) - 订单管理（待实现数据获取）
- **Inventory** (`/inventory`) - 库存管理（待实现数据获取）
- **Finance** (`/finance`) - 财务管理（待实现数据获取）

---

## 💡 提示

1. **数据库连接问题不影响前端开发**：可以先启动前端查看界面
2. **后端可以在没有数据库连接的情况下启动**：但 GraphQL 查询会失败
3. **数据库表已创建**：使用 SQL 脚本直接创建，不依赖 Prisma migrate
4. **后续优化**：解决 Prisma 连接问题后，可以使用 Prisma Client 进行数据操作

---

**最后更新：** 2025-12-25  
**状态：** 服务已配置，可以启动




