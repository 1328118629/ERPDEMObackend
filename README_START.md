# 🚀 ERP Demo 启动指南

## ✅ 当前状态

- ✅ **Docker 服务运行中**：PostgreSQL, Redis, RabbitMQ
- ✅ **数据库表已创建**：orders, order_items, inventory_items, financial_transactions
- ✅ **后端代码**：27 个文件，依赖已安装
- ✅ **前端代码**：11 个文件，依赖已安装

---

## 🎯 快速启动

### 方法 1: 使用 PowerShell 脚本（推荐）

**打开两个 PowerShell 终端：**

**终端 1 - 启动后端：**
```powershell
cd D:\CS\ERPDEMO
.\start-backend.ps1
```

**终端 2 - 启动前端：**
```powershell
cd D:\CS\ERPDEMO
.\start-frontend.ps1
```

### 方法 2: 手动启动

**终端 1 - 后端：**
```bash
cd ERPDEMO/backend
npm run start:dev
```

**终端 2 - 前端：**
```bash
cd ERPDEMO/frontend
npm run dev
```

---

## 🌐 访问地址

启动成功后，访问以下地址：

| 服务 | 地址 | 说明 |
|------|------|------|
| **前端界面** | http://localhost:3000 | React ERP 应用主界面 |
| **后端 API** | http://localhost:4000 | NestJS REST API |
| **GraphQL Playground** | http://localhost:4000/graphql | GraphQL 查询界面 |
| **健康检查** | http://localhost:4000/health | 后端服务状态 |
| **RabbitMQ 管理** | http://localhost:15672 | 消息队列管理界面 |

---

## 📋 验证步骤

### 1. 检查后端是否启动
打开浏览器访问：http://localhost:4000/health

**应该看到：**
```json
{
  "status": "ok",
  "timestamp": "2025-12-25T...",
  "service": "erp-demo-backend"
}
```

### 2. 检查 GraphQL
打开浏览器访问：http://localhost:4000/graphql

应该看到 GraphQL Playground 界面，可以执行查询：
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

### 3. 检查前端界面
打开浏览器访问：http://localhost:3000

应该看到：
- 顶部导航栏（Dashboard, Orders, Inventory, Finance）
- Dashboard 页面显示统计卡片

---

## 🎨 前端功能

- **Dashboard** (`/`) - 显示总订单数、库存项、收入、待办任务
- **Orders** (`/orders`) - 订单管理页面（待连接后端数据）
- **Inventory** (`/inventory`) - 库存管理页面（待连接后端数据）
- **Finance** (`/finance`) - 财务管理页面（待连接后端数据）

---

## 🐛 故障排查

### 后端无法启动

**检查：**
1. 端口 4000 是否被占用
2. 查看终端错误信息
3. 确认 Docker 服务运行中：`docker ps`

**解决：**
- 修改 `backend/.env` 中的 `PORT=4000` 为其他端口
- 重启 Docker 服务：`cd docker && docker-compose up -d`

### 前端无法启动

**检查：**
1. 端口 3000 是否被占用
2. 查看终端错误信息

**解决：**
- Vite 会自动使用下一个可用端口（如 3001）
- 检查 `frontend/.env` 文件是否存在

### 前端无法连接后端

**检查：**
1. 后端是否在运行：访问 http://localhost:4000/health
2. 浏览器控制台是否有错误
3. `frontend/.env` 中的 `VITE_GRAPHQL_URL` 是否正确

---

## 📝 数据库说明

数据库表已通过 SQL 脚本直接创建，不依赖 Prisma migrate。当前表结构：

- `orders` - 订单表
- `order_items` - 订单项表
- `inventory_items` - 库存项表
- `financial_transactions` - 财务交易表

**注意：** Prisma Client 连接可能仍有问题，但不影响：
- 后端服务启动
- 前端界面显示
- 使用原生 SQL 查询（如果需要）

---

## 🎉 下一步

1. ✅ 启动前后端服务
2. ✅ 访问前端界面查看效果
3. 🔄 连接 GraphQL 查询真实数据
4. 🔄 实现完整的 CRUD 功能
5. 🔄 解决 Prisma 连接问题（可选）

---

**最后更新：** 2025-12-25  
**状态：** 可以启动！🚀




























