# DRONEX V3 数据库设计 — 第一版

> 状态：设计稿，尚未执行 SQL。数据库建议使用独立 Supabase 项目。表名采用英文 snake_case，金额使用 numeric，不使用浮点数。

## 1. 设计原则

1. 数据库保存商品、SKU、库存、订单、运费报价、支付、物流和询价的真实状态。
2. 所有商品和订单金额统一 USD；订单提交后保存商品名称、SKU、单价等快照，避免商品后续编辑影响历史订单。
3. 可售商品和军用展示商品使用明确类型区分，服务端和数据库都要阻止军用展示商品进入购物车/订单。
4. 库存按 SKU 管理。付款成功才正式扣减；客户确认运费报价后可建立有期限的库存预留。
5. 支付通知、库存扣减和订单状态推进必须具备幂等性。
6. 客户只可读取自己的订单；管理员权限通过数据库角色校验，不能只靠隐藏后台入口。
7. RLS 默认拒绝访问，按具体业务开放最小权限。

## 2. 核心表

### 2.1 profiles
客户资料，关联 Supabase Auth 用户。
- id uuid primary key references auth.users(id)
- email text
- full_name text
- phone text
- created_at timestamptz
- updated_at timestamptz

允许访客下单时，订单客户信息直接保存在订单快照中，user_id 可为空；不要求客户必须先注册。

### 2.2 user_roles
后台角色。
- user_id uuid references auth.users(id)
- role text：admin / super_admin
- created_at timestamptz
- 主键建议 (user_id, role)

只有受信任的服务端流程可授予角色。客户端不能自行提升权限。

### 2.3 brands
- id uuid primary key
- name text not null
- slug text unique not null
- description text
- logo_url text
- is_active boolean default true
- 时间字段

### 2.4 categories
- id uuid primary key
- parent_id uuid null references categories(id)
- name text not null
- slug text unique not null
- description text
- sort_order int default 0
- is_active boolean default true

### 2.5 products
商品主资料。
- id uuid primary key
- brand_id uuid null references brands(id)
- category_id uuid null references categories(id)
- product_type text not null：standard / military_display
- name text not null
- slug text unique not null
- model text
- short_description text
- description text
- specifications jsonb default '{}'
- cover_image_url text
- is_published boolean default false
- sort_order int default 0
- 时间字段

约束：product_type 只能为上述两种值。军用展示商品不得被下单接口接受。

### 2.6 product_images
- id uuid primary key
- product_id uuid references products(id) on delete cascade
- storage_path text not null
- alt_text text
- sort_order int default 0

商品图片存 Supabase Storage，数据库只存路径/URL，不把图片二进制放入表。

### 2.7 product_skus
每个可售规格对应一个 SKU；库存和价格按 SKU 管理。
- id uuid primary key
- product_id uuid references products(id)
- sku_code text unique not null
- variant_name text
- price_usd numeric(12,2) not null
- compare_at_price_usd numeric(12,2) null
- stock_on_hand integer not null default 0
- stock_reserved integer not null default 0
- is_active boolean default true
- created_at / updated_at timestamptz

约束：价格不小于 0；库存及预留库存不小于 0；预留库存不得大于现有库存。可售数量为 stock_on_hand - stock_reserved。

### 2.8 orders
订单主表及客户/收货信息快照。
- id uuid primary key
- order_number text unique not null
- user_id uuid null references auth.users(id)
- customer_email text not null
- customer_name text not null
- customer_phone text
- shipping_country text not null
- shipping_state text
- shipping_city text not null
- shipping_postal_code text
- shipping_address_line1 text not null
- shipping_address_line2 text
- currency char(3) not null default 'USD'
- items_subtotal_usd numeric(12,2) not null
- shipping_fee_usd numeric(12,2) null
- total_usd numeric(12,2) null
- status text not null
- accepted_quote_id uuid null（在报价表建立后加外键）
- quote_expires_at timestamptz null
- stock_reserved_until timestamptz null
- customer_note text
- created_at / updated_at timestamptz

订单金额在服务器端根据数据库价格计算。运费报价确认前，shipping_fee_usd 和 total_usd 可为空；报价确认时保存金额快照。

### 2.9 order_items
订单商品行快照。
- id uuid primary key
- order_id uuid references orders(id) on delete restrict
- product_id uuid null references products(id)
- sku_id uuid null references product_skus(id)
- product_name_snapshot text not null
- model_snapshot text
- sku_code_snapshot text not null
- variant_snapshot text
- unit_price_usd numeric(12,2) not null
- quantity integer not null
- line_total_usd numeric(12,2) not null

仅允许普通可售商品写入。数据库函数/服务端事务需检查商品类型、SKU 状态和库存。

### 2.10 shipping_quotes
一笔订单可有多次报价历史，但同一时间只有一个有效报价。
- id uuid primary key
- order_id uuid references orders(id) on delete restrict
- version integer not null
- origin text not null default 'Hong Kong'
- shipping_fee_usd numeric(12,2) not null
- carrier_quote_reference text
- admin_note text
- valid_until timestamptz not null
- status text not null：draft / sent / accepted / rejected / expired / superseded
- created_by uuid null references auth.users(id)
- created_at timestamptz
- 唯一约束建议 (order_id, version)

客户接受报价时，服务端将报价金额写入订单金额快照并推进订单状态。

### 2.11 stock_reservations
有期限的 SKU 库存预留。
- id uuid primary key
- order_id uuid references orders(id)
- sku_id uuid references product_skus(id)
- quantity integer not null
- status text not null：active / consumed / released / expired
- expires_at timestamptz not null
- created_at timestamptz

创建/释放/消费预留必须在数据库事务内更新 SKU 预留数量，防止并发超卖。只有支付成功后将预留转为正式扣减；预留过期自动释放。

### 2.12 payments
支付尝试与服务端验证结果。
- id uuid primary key
- order_id uuid references orders(id)
- provider text not null：paypal / usdt_trc20
- amount_usd numeric(12,2) not null
- status text not null：pending / processing / succeeded / failed / expired / refunded
- provider_reference text（PayPal order/capture reference 或链上交易哈希）
- idempotency_key text unique
- verified_at timestamptz
- verification_data jsonb（只存必要的验证摘要，避免保存敏感凭据）
- created_at / updated_at timestamptz

同一订单可有失败的支付尝试，但成功支付必须受唯一性/事务约束，不能重复扣库存。

### 2.13 shipments
- id uuid primary key
- order_id uuid references orders(id)
- carrier_name text
- tracking_number text
- tracking_url text
- shipped_at timestamptz
- delivered_at timestamptz
- admin_note text
- created_at / updated_at timestamptz

第一版由管理员录入物流信息，不自动连接货代系统。

### 2.14 product_inquiries
军用展示商品独立询价，不混入普通订单。
- id uuid primary key
- product_id uuid references products(id)
- customer_name text not null
- customer_email text not null
- customer_country text
- message text
- status text not null default 'new'：new / contacted / in_progress / closed
- admin_note text
- created_at / updated_at timestamptz

提交询价时需校验对应商品为 military_display。

### 2.15 order_status_history
- id uuid primary key
- order_id uuid references orders(id)
- from_status text
- to_status text not null
- changed_by uuid null references auth.users(id)
- note text
- created_at timestamptz

用于审计订单状态变化。

## 3. 关键业务事务

### 创建订单
- 客户端只提交 SKU ID、数量和客户/地址资料。
- 服务端重新读取商品、SKU、价格、上架状态和库存。
- 拒绝 military_display 商品或无效/下架 SKU。
- 服务器端计算小计，保存商品快照。
- 创建订单及订单行，状态为 awaiting_shipping_quote。
- 不接收客户端传入的最终商品价格、运费或总额作为可信值。

### 客户接受运费报价
- 校验报价属于该订单、状态为 sent、未过期。
- 重新确认库存可用。
- 在事务内建立库存预留、保存运费与总额快照、设置预留截止时间并更新订单状态。
- 重复点击必须返回同一结果，不重复预留。

### 支付成功
- 只能由服务端校验 PayPal 捕获结果或 USDT TRC20 链上转账后推进。
- 校验订单金额、币种、收款账户/地址和支付唯一标识。
- 在同一事务内将支付记录置为成功、消费库存预留、正式扣减 SKU 库存并更新订单为 paid。
- 重复 webhook/重复交易处理必须幂等。

### 取消或过期
- 未付款订单取消或预留过期时，释放预留库存。
- 已付款订单不能通过普通取消流程直接恢复库存；需由管理员走明确的退款/退货处理流程。

## 4. Supabase 安全策略方向

- 开启相关表 RLS。
- 商品、品牌、分类、公开 SKU：匿名用户只读已发布商品及启用 SKU。
- 客户订单：客户只能读取自己的订单；访客订单需使用受控查询凭证或邮件验证机制，不能开放按订单号任意读取。
- 订单创建、报价接受、库存预留、支付确认等写操作经服务端 API/受限数据库函数完成。
- 管理后台表仅允许通过 user_roles 校验的管理员访问。
- service_role、PayPal secret、TRON API Key 等只放服务端环境变量，绝不写入前端或提交 Git。
- 不允许客户端直接更新 SKU 库存、订单付款状态或支付验证字段。

## 5. Supabase Storage

建议创建商品媒体 bucket（例如 product-media）。
- 商品公开图片可通过公开 URL 展示。
- 管理员上传/删除商品图片。
- 文件路径按商品 ID 组织。
- 不将支付凭据、客户证件或其他非公开资料放入公开 bucket。

## 6. 暂不在本设计中固化的事项

以下需要在开始真实集成前取得实际账户信息或完成技术验证：
- DRONEX 独立 Supabase 项目及区域。
- PayPal 商户账户和实际结账配置。
- USDT TRC20 收款地址。
- TRON 节点/API 服务配置。
- 客户是否必须注册，或是否默认允许访客下单（本设计默认允许访客下单）。
- 库存预留时长（建议报价确认后设置短时限，由后台配置）。
- 订单号格式和客户邮件通知服务。

本文件是结构设计，不是可直接执行的 SQL migration。正式建表时应拆分为按顺序编号的 SQL 文件，并在测试项目验证 RLS、并发库存和支付幂等逻辑后再应用到生产数据库。
