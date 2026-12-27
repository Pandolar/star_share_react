import React, { useState, useEffect, useCallback } from 'react';
import {
    Alert,
    Table,
    TableHeader,
    TableColumn,
    TableBody,
    TableRow,
    TableCell,
    Input,
    Button,
    Dropdown,
    DropdownTrigger,
    DropdownMenu,
    DropdownItem,
    Chip,
    Pagination,
    Modal,
    ModalContent,
    ModalHeader,
    ModalBody,
    ModalFooter,
    useDisclosure,
    Card,
    CardBody,
    CardHeader,
    Textarea,
    Select,
    SelectItem,
    Spinner,
} from '@heroui/react';
import {
    Search,
    MoreVertical,
    Edit,
    Trash2,
    Eye,
    ShoppingCart,
    Filter,
    RefreshCw,
    PackageCheck,
} from 'lucide-react';
import dayjs from 'dayjs';
import { useSearchParams } from 'react-router-dom';
import adminApiService from '../../services/adminApi';
import { Order, UpdateOrderRequest, OrderQueryParams } from '../../types/admin';
import { showToast } from '../../components/Toast';
import type { SourceDomainStats } from '../../types/admin';
import { LongTextPreview, PackageSummary, UserSummary } from '../../components/admin/AdminEntitySummary';
import ExactSearchPopover from '../../components/admin/ExactSearchPopover';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import { AdminPageTitle } from '../../admin/ui';

/**
 * 订单管理页面
 * 提供订单的查看、编辑、删除功能
 */
const OrdersManagePage: React.FC = () => {
    const { can } = useAdminAuth();
    const canUpdate = can('order.update');
    const canDelete = can('order.delete');
    const canRefund = can('order.refund.manage');
    const canFulfill = can('order.exception.fulfill');
    const [urlSearchParams, setUrlSearchParams] = useSearchParams();
    const urlQuery = (urlSearchParams.get('query') || '').trim();
    // 状态管理
    const [orders, setOrders] = useState<Order[]>([]);
    const [loading, setLoading] = useState(false);
    const [searchInput, setSearchInput] = useState(urlQuery);
    const [searchQuery, setSearchQuery] = useState(urlQuery);
    const [statusFilter, setStatusFilter] = useState<string>('all');
    const [paymentStateFilter, setPaymentStateFilter] = useState<string>('all');
    const [sourceDomainFilter, setSourceDomainFilter] = useState('');
    const [exactDraft, setExactDraft] = useState<Record<string, string>>({});
    const [exactFilters, setExactFilters] = useState<Record<string, string>>({});
    const [sourceStats, setSourceStats] = useState<SourceDomainStats | null>(null);
    const [currentPage, setCurrentPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const [total, setTotal] = useState(0);
    const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
    const [formData, setFormData] = useState<Partial<UpdateOrderRequest>>({});
    const [fulfillmentSubmitting, setFulfillmentSubmitting] = useState(false);
    const [refundSubmitting, setRefundSubmitting] = useState(false);
    const [refundRemark, setRefundRemark] = useState('');

    // Modal控制
    const { isOpen: isEditOpen, onOpen: onEditOpen, onClose: onEditClose } = useDisclosure();
    const { isOpen: isViewOpen, onOpen: onViewOpen, onClose: onViewClose } = useDisclosure();
    const { isOpen: isDeleteOpen, onOpen: onDeleteOpen, onClose: onDeleteClose } = useDisclosure();
    const { isOpen: isFulfillmentOpen, onOpen: onFulfillmentOpen, onClose: onFulfillmentClose } = useDisclosure();
    const { isOpen: isRefundOpen, onOpen: onRefundOpen, onClose: onRefundClose } = useDisclosure();

    const [pageSize, setPageSize] = useState<number>(10);

  // 状态选项
  const statusOptions = [
    { key: 'all', label: '全部状态' },
    { key: 'pending', label: '待支付' },
    { key: 'paid', label: '已支付' },
    { key: 'failed', label: '支付失败' },
  ];
    const paymentStateOptions = [
        { key: 'all', label: '全部资金状态' },
        { key: 'received', label: '到账处理中' },
        { key: 'review', label: '待核对' },
        { key: 'refund_pending', label: '待退款' },
        { key: 'refunded', label: '已退款' },
    ];

    // 获取订单列表
    const fetchOrders = useCallback(async () => {
        setLoading(true);
        try {
            const params: OrderQueryParams = {
                current_page: currentPage,
                page_size: pageSize,
            };

            if (searchQuery.trim()) {
                params.querystring = searchQuery.trim();
            }

            if (statusFilter !== 'all') {
                params.status = statusFilter as 'pending' | 'paid' | 'failed';
            }
            if (paymentStateFilter !== 'all') params.payment_state = paymentStateFilter;
            if (sourceDomainFilter.trim()) {
                params.source_domain = sourceDomainFilter.trim().toLowerCase();
            }
            if (exactFilters.id) params.id = Number(exactFilters.id);
            if (exactFilters.user_id) params.user_id = Number(exactFilters.user_id);
            if (exactFilters.email) params.email = exactFilters.email;
            if (exactFilters.package_id) params.package_id = Number(exactFilters.package_id);
            if (exactFilters.order_id) params.order_id = exactFilters.order_id;
            if (exactFilters.trade_no) params.trade_no = exactFilters.trade_no;

            const response = await adminApiService.getOrders(params);

            if (response.code === 20000) {
                setOrders(Array.isArray(response.data) ? response.data : []);
                const totalNum = Number(response.total) || 0;
                const nextTotalPages = Math.max(1, Math.ceil(totalNum / pageSize));
                setTotal(totalNum);
                setTotalPages(nextTotalPages);
                if (currentPage > nextTotalPages) setCurrentPage(nextTotalPages);
            } else {
                // 错误捕获：显示空表格
                setOrders([]);
                setTotal(0);
                setTotalPages(1);
                showToast(response.msg || '获取订单列表失败', 'error');
            }
        } catch {
            // 错误捕获：显示空表格
            setOrders([]);
            setTotal(0);
            setTotalPages(1);
            showToast('获取订单列表失败', 'error');
        } finally {
            setLoading(false);
        }
    }, [currentPage, exactFilters, searchQuery, statusFilter, paymentStateFilter, sourceDomainFilter, pageSize]);


    useEffect(() => {
        void adminApiService.getOrderSourceStats().then((response) => {
            if (response.code === 20000) setSourceStats(response.data);
        }).catch(() => undefined);
    }, []);
    // 初始化和依赖更新
    useEffect(() => {
        fetchOrders();
    }, [fetchOrders]);

    useEffect(() => {
        setSearchInput(urlQuery);
        setSearchQuery(urlQuery);
        setCurrentPage(1);
    }, [urlQuery]);

    // 处理搜索
    const handleSearch = () => {
        const nextQuery = searchInput.trim();
        setUrlSearchParams(nextQuery ? { query: nextQuery } : {}, { replace: true });
        if (currentPage === 1 && searchQuery === nextQuery) {
            fetchOrders();
            return;
        }
        setCurrentPage(1);
        setSearchQuery(nextQuery);
    };

    // 处理重置
    const handleReset = () => {
        setSourceDomainFilter('');
        setSearchInput('');
        setSearchQuery('');
        setStatusFilter('all');
        setPaymentStateFilter('all');
        setExactDraft({});
        setExactFilters({});
        setCurrentPage(1);
        setUrlSearchParams({}, { replace: true });
    };

    // 处理编辑订单
    const handleEdit = async () => {
        try {
            if (!selectedOrder) return;

            const updateData = {
                id: selectedOrder.id,
                ...formData
            } as UpdateOrderRequest;

            const response = await adminApiService.updateOrder(updateData);
            if (response.code === 20000) {
                showToast('更新订单成功', 'success');
                onEditClose();
                fetchOrders();
                setFormData({});
                setSelectedOrder(null);
            } else {
                showToast(response.msg || '更新订单失败', 'error');
            }
        } catch {
            showToast('更新订单失败', 'error');
        }
    };

    // 处理删除订单
    const handleDelete = async () => {
        try {
            if (!selectedOrder) return;

            const response = await adminApiService.deleteOrder(selectedOrder.id);
            if (response.code === 20000) {
                showToast('删除订单成功', 'success');
                onDeleteClose();
                fetchOrders();
                setSelectedOrder(null);
            } else {
                showToast(response.msg || '删除订单失败', 'error');
            }
        } catch {
            showToast('删除订单失败', 'error');
        }
    };

    // 打开编辑Modal
    const openEditModal = (order: Order) => {
        setSelectedOrder(order);
        setFormData({
            status: order.status,
            remarks: order.remarks || '',
        });
        onEditOpen();
    };

    // 打开查看Modal
    const openViewModal = (order: Order) => {
        setSelectedOrder(order);
        onViewOpen();
    };

    // 打开删除Modal
    const openDeleteModal = (order: Order) => {
        setSelectedOrder(order);
        onDeleteOpen();
    };

    const openFulfillmentModal = (order: Order) => {
        setSelectedOrder(order);
        onFulfillmentOpen();
    };

    const handleFulfillment = async () => {
        if (!selectedOrder || fulfillmentSubmitting) return;
        setFulfillmentSubmitting(true);
        try {
            const response = await adminApiService.fulfillOrder(selectedOrder.id);
            if (response.code === 20000) {
                showToast('补单成功，用户套餐已开通', 'success');
                onFulfillmentClose();
                setSelectedOrder(null);
                await fetchOrders();
            } else {
                showToast(response.msg || '补单失败', 'error');
            }
        } catch {
            showToast('补单失败', 'error');
        } finally {
            setFulfillmentSubmitting(false);
        }
    };

    const openRefundModal = (order: Order) => {
        setSelectedOrder(order);
        setRefundRemark('');
        onRefundOpen();
    };
    const handleRefundAction = async () => {
        if (!selectedOrder || refundSubmitting || !refundRemark.trim()) return;
        const action = selectedOrder.refund_status === 'pending' ? 'refund_confirm' : 'refund_pending';
        setRefundSubmitting(true);
        try {
            const response = await adminApiService.updateOrderRefund({ id: selectedOrder.id, action, ...(action === 'refund_confirm' ? { remark: refundRemark.trim() } : { reason: refundRemark.trim() }) });
            if (response.code !== 20000) throw new Error(response.msg || '退款登记失败');
            showToast(action === 'refund_confirm' ? '已登记渠道退款完成' : '已转为待退款', 'success');
            onRefundClose(); setSelectedOrder(null); setRefundRemark(''); await fetchOrders();
        } catch (error) { showToast(error instanceof Error ? error.message : '退款登记失败', 'error'); }
        finally { setRefundSubmitting(false); }
    };

    // 状态渲染
    const renderStatus = ({status, payment_state: state}: Order) => {
        if (state) {
            const labels = { active: '待支付', superseded: '已替换', expired: '已超时', cancelled: '已取消',
                received: '已到账，处理中', fulfilled: '已完成', review: '到账待核对', refund_pending: '待退款', refunded: '已退款' };
            const color = state === 'fulfilled' ? 'success' : ['active', 'received', 'review', 'refund_pending'].includes(state) ? 'warning' : 'default';
            return <Chip color={color} variant="flat" size="sm">{labels[state]}</Chip>;
        }
        const colorMap = {
            pending: 'warning',
            paid: 'success',
            failed: 'danger',
        } as const;

        const labelMap = {
            pending: '待支付',
            paid: '已支付',
            failed: '支付失败',
        };

        return (
            <Chip
                color={colorMap[status as keyof typeof colorMap] || 'default'}
                variant="flat"
                size="sm"
            >
                {labelMap[status as keyof typeof labelMap] || status}
            </Chip>
        );
    };

    const renderInvoiceStatus = (order: Order) => {
        if (!order.invoice_requested) return <Chip size="sm" variant="flat">未申请</Chip>;
        const labels: Record<string, string> = { not_requested: '未申请', awaiting_payment: '待支付', pending_issue: '待开票', processing: '开票中', on_hold: '暂缓开票', issued: '已开票', cancelled: '已取消', payment_exception: '异常到账' };
        const color = order.invoice_status === 'issued' ? 'success' : order.invoice_status === 'processing' ? 'primary' : order.invoice_status === 'pending_issue' || order.invoice_status === 'on_hold' ? 'warning' : 'default';
        return <Chip size="sm" color={color} variant="flat">{labels[order.invoice_status || 'awaiting_payment']}</Chip>;
    };

    // 操作按钮渲染
    const renderActions = (order: Order) => (
        <Dropdown>
            <DropdownTrigger>
                <Button
                    isIconOnly
                    variant="light"
                    size="sm"
                    aria-label="订单操作"
                >
                    <MoreVertical className="w-4 h-4" />
                </Button>
            </DropdownTrigger>
            <DropdownMenu aria-label="订单操作" disabledKeys={[...(!canUpdate || order.financial_order ? ['edit'] : []), ...(!canDelete || order.financial_order ? ['delete'] : [])]}>
                <DropdownItem
                    key="view"
                    startContent={<Eye className="w-4 h-4" />}
                    onPress={() => openViewModal(order)}
                >
                    查看详情
                </DropdownItem>
                {order.manual_fulfillment_allowed && canFulfill ? (
                    <DropdownItem
                        key="fulfill"
                        color="success"
                        startContent={<PackageCheck className="w-4 h-4" />}
                        onPress={() => openFulfillmentModal(order)}
                    >
                        一键补单
                    </DropdownItem>
                ) : null}
                {canRefund && order.status === 'failed' && order.paid_amount != null && order.refund_status !== 'refunded' ? (
                    <DropdownItem key="refund" color="warning" onPress={() => openRefundModal(order)}>
                        {order.refund_status === 'pending' ? '确认渠道已退款' : '转为待退款'}
                    </DropdownItem>
                ) : null}
                <DropdownItem
                    key="edit"
                    startContent={<Edit className="w-4 h-4" />}
                    onPress={() => openEditModal(order)}
                >
                    编辑
                </DropdownItem>
                <DropdownItem
                    key="delete"
                    color="danger"
                    startContent={<Trash2 className="w-4 h-4" />}
                    onPress={() => openDeleteModal(order)}
                >
                    删除
                </DropdownItem>
            </DropdownMenu>
        </Dropdown>
    );

    return (
        <div className="space-y-6">
            <AdminPageTitle title="订单管理" description="查看订单支付、来源与履约状态，支持精确筛选和审计。" icon={<ShoppingCart className="mr-2 inline-block h-6 w-6 text-primary" />} />

            {/* 搜索和筛选区域 */}
            <Card>
                <CardHeader>
                    <div className="flex items-center gap-2">
                        <Filter className="w-4 h-4" />
                        <span className="font-medium">筛选条件</span>
                    </div>
                </CardHeader>
                <CardBody>
                    <div className="admin-filter-grid">
                        <Input
                            size="sm"
                            className="admin-filter-search"
                            placeholder="搜索订单号、交易号、用户、邮箱或套餐..."
                            value={searchInput}
                            onValueChange={setSearchInput}
                            startContent={<Search className="w-4 h-4 text-default-400" />}
                            onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                        />
                        <Select
                            size="sm"
                            placeholder="选择状态"
                            selectedKeys={[statusFilter]}
                            onSelectionChange={(keys) => {
                                setStatusFilter(String(Array.from(keys)[0] || 'all'));
                                setCurrentPage(1);
                            }}
                            className="w-full sm:w-40"
                        >
                            {statusOptions.map((option) => (
                                <SelectItem key={option.key}>
                                    {option.label}
                                </SelectItem>
                            ))}
                        </Select>
                        <Select
                            size="sm"
                            aria-label="资金状态"
                            placeholder="资金状态"
                            selectedKeys={[paymentStateFilter]}
                            onSelectionChange={(keys) => { setPaymentStateFilter(String(Array.from(keys)[0] || 'all')); setCurrentPage(1); }}
                            className="w-full sm:w-40"
                        >
                            {paymentStateOptions.map((option) => <SelectItem key={option.key}>{option.label}</SelectItem>)}
                        </Select>
                        <Input
                            size="sm"
                            aria-label="来源域名"
                            placeholder="筛选完整来源域名"
                            value={sourceDomainFilter}
                            onValueChange={(value) => { setSourceDomainFilter(value); setCurrentPage(1); }}
                        />
                        <ExactSearchPopover
                            fields={[
                                { key: 'id', label: '记录 ID', type: 'number' },
                                { key: 'user_id', label: '用户 ID', type: 'number' },
                                { key: 'email', label: '用户邮箱', type: 'email' },
                                { key: 'package_id', label: '套餐 ID', type: 'number' },
                                { key: 'order_id', label: '订单号' },
                                { key: 'trade_no', label: '交易号' },
                            ]}
                            values={exactDraft}
                            onChange={(key, value) => setExactDraft((current) => ({ ...current, [key]: value }))}
                            onApply={() => { setExactFilters({ ...exactDraft }); setCurrentPage(1); }}
                            onClear={() => { setExactDraft({}); setExactFilters({}); setCurrentPage(1); }}
                        />
                        <div className="admin-filter-actions">
                            <Button
                                size="sm"
                                color="primary"
                                onPress={handleSearch}
                                startContent={<Search className="w-4 h-4" />}
                            >
                                搜索
                            </Button>
                            <Button
                                variant="bordered"
                                onPress={handleReset}
                                startContent={<RefreshCw className="w-4 h-4" />}
                            >
                                重置
                            </Button>
                        </div>
                    </div>
                </CardBody>
            </Card>

            {/* 操作区域 */}
            <div className="flex flex-wrap items-center gap-2 text-sm text-default-600">
                <span>共 {total} 个订单</span>
                {sourceStats?.domains.slice(0, 3).map((item) => <Chip key={item.label} size="sm" variant="flat">{item.label} {item.count}</Chip>)}
            </div>
            {/* 订单表格 */}
            <Card>
                <CardBody className="p-0">
                    <Table
                        aria-label="订单列表"
                        isHeaderSticky
                        classNames={{
                            wrapper: "max-h-[640px] overflow-x-auto",
                            table: "min-w-[1120px]",
                        }}
                    >
                        <TableHeader>
                            <TableColumn width={280}>订单 / 交易号</TableColumn>
                            <TableColumn width={250}>用户</TableColumn>
                            <TableColumn width={280}>套餐</TableColumn>
                            <TableColumn width={180}>来源域名</TableColumn>
                            <TableColumn width={150}>支付</TableColumn>
                            <TableColumn width={130}>开票</TableColumn>
                            <TableColumn width={240}>备注</TableColumn>
                            <TableColumn width={80}>操作</TableColumn>
                        </TableHeader>
                        <TableBody
                            isLoading={loading}
                            loadingContent={<Spinner label="加载中..." />}
                            emptyContent="暂无订单数据"
                        >
                            {orders.map((order) => (
                                <TableRow key={order.id} onDoubleClick={() => { if (canUpdate && !order.financial_order) openEditModal(order); }}>
                                    <TableCell>
                                        <div className="max-w-72 space-y-1">
                                            <p className="break-all text-sm font-medium" title={order.order_id}>{order.order_id}</p>
                                            <p className="break-all text-xs text-default-500" title={order.trade_no || ''}>交易号：{order.trade_no || '渠道未返回'}</p>
                                            <p className="text-[11px] text-default-400">订单 #{order.id} · {dayjs(order.created_at).format('YYYY-MM-DD HH:mm')}</p>
                                        </div>
                                    </TableCell>
                                    <TableCell>
                                        <UserSummary user={order.user} userId={order.user_id} />
                                    </TableCell>
                                    <TableCell>
                                        <PackageSummary packageInfo={order.package} packageId={order.package_id} />
                                    </TableCell>
                                    <TableCell><code className="text-xs text-default-600">{order.source_domain || '历史记录 / 未知来源'}</code></TableCell>
                                    <TableCell>
                                        <div className="space-y-1.5">
                                            {renderStatus(order)}
                                            <p className="text-xs text-default-500">{order.paid_amount != null ? `实付 ¥${Number(order.paid_amount).toFixed(2)}` : order.payable_amount != null ? `应付 ¥${Number(order.payable_amount).toFixed(2)}` : '金额未记录'}</p>
                                            {order.gateway_paid_at ? <p className="text-[11px] text-default-400">渠道到账：{dayjs(order.gateway_paid_at).format('YYYY-MM-DD HH:mm')}</p> : null}
                                        </div>
                                    </TableCell>
                                    <TableCell>{renderInvoiceStatus(order)}</TableCell>
                                    <TableCell>
                                        <LongTextPreview value={order.remarks} className="max-w-56" />
                                    </TableCell>
                                    <TableCell>{renderActions(order)}</TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </CardBody>
            </Card>

            {/* 分页 */}
            {totalPages > 0 && (
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-sm text-default-600">
                        <span>每页</span>
                        <Select
                            aria-label="每页数量"
                            selectedKeys={[String(pageSize)]}
                            onSelectionChange={(keys) => {
                                setPageSize(Number(Array.from(keys)[0] || 10));
                                setCurrentPage(1);
                            }}
                            className="w-28"
                        >
                            <SelectItem key="10">10</SelectItem>
                            <SelectItem key="30">30</SelectItem>
                            <SelectItem key="100">100</SelectItem>
                            <SelectItem key="1000">1000</SelectItem>
                        </Select>
                        <span>条，共 {total} 条</span>
                    </div>
                    <Pagination
                        total={totalPages}
                        page={currentPage}
                        onChange={setCurrentPage}
                        showControls
                        showShadow
                        color="primary"
                    />
                </div>
            )}

            {/* 编辑订单Modal */}
            <Modal
                isOpen={isEditOpen}
                onClose={onEditClose}
                size="xl"
            >
                <ModalContent>
                    <ModalHeader className="flex gap-2 items-center">
                        <Edit className="w-5 h-5" />
                        编辑订单
                    </ModalHeader>
                    <ModalBody>
                        <div className="space-y-4">
                            <Select
                                label="订单状态"
                                placeholder="选择订单状态"
                                selectedKeys={formData.status ? [formData.status] : []}
                                onSelectionChange={(keys) => setFormData({ ...formData, status: String(Array.from(keys)[0] || 'pending') as 'pending' | 'paid' | 'failed' })}
                            >
                                <SelectItem key="pending">待支付</SelectItem>
                                <SelectItem key="paid">已支付</SelectItem>
                                <SelectItem key="failed">支付失败</SelectItem>
                            </Select>
                            <Textarea
                                label="备注"
                                placeholder="请输入备注信息"
                                value={formData.remarks || ''}
                                onValueChange={(remarks) => setFormData({ ...formData, remarks })}
                                minRows={3}
                            />
                        </div>
                    </ModalBody>
                    <ModalFooter>
                        <Button variant="light" onPress={onEditClose}>
                            取消
                        </Button>
                        <Button color="primary" onPress={handleEdit}>
                            保存
                        </Button>
                    </ModalFooter>
                </ModalContent>
            </Modal>

            {/* 查看订单详情Modal */}
            <Modal
                isOpen={isViewOpen}
                onClose={onViewClose}
                size="2xl"
            >
                <ModalContent>
                    <ModalHeader className="flex gap-2 items-center">
                        <Eye className="w-5 h-5" />
                        订单详情
                    </ModalHeader>
                    <ModalBody>
                        {selectedOrder && (
                            <div className="space-y-4">
                                <div className="grid gap-4 sm:grid-cols-2">
                                    <div className="rounded-xl border border-divider p-3 sm:col-span-2">
                                        <p className="mb-2 text-sm text-default-500">用户</p>
                                        <UserSummary user={selectedOrder.user} userId={selectedOrder.user_id} />
                                    </div>
                                    <div className="rounded-xl border border-divider p-3 sm:col-span-2">
                                        <p className="mb-2 text-sm text-default-500">套餐</p>
                                        <PackageSummary packageInfo={selectedOrder.package} packageId={selectedOrder.package_id} />
                                    </div>
                                    <div className="sm:col-span-2">
                                        <span className="text-sm text-default-500">订单号</span>
                                        <div className="break-all font-medium">{selectedOrder.order_id}</div>
                                    </div>
                                    <div className="sm:col-span-2">
                                        <span className="text-sm text-default-500">交易号</span>
                                        <div className="break-all font-medium">{selectedOrder.trade_no || '渠道未返回'}</div>
                                    </div>
                                    <div>
                                        <span className="text-sm text-default-500">订单状态</span>
                                        <div className="mt-1">{renderStatus(selectedOrder)}</div>
                                    </div>
                                    <div>
                                        <span className="text-sm text-default-500">开票状态</span>
                                        <div className="mt-1">{renderInvoiceStatus(selectedOrder)}</div>
                                    </div>
                                    <div>
                                        <span className="text-sm text-default-500">套餐原价 / {selectedOrder.invoice_requested ? '开票价' : '应付'}</span>
                                        <div className="font-medium">¥{Number(selectedOrder.base_amount || 0).toFixed(2)} / ¥{Number(selectedOrder.payable_amount || 0).toFixed(2)}</div>
                                    </div>
                                    <div>
                                        <span className="text-sm text-default-500">实付金额</span>
                                        <div className="font-medium">{selectedOrder.paid_amount != null ? `¥${Number(selectedOrder.paid_amount).toFixed(2)}` : '-'}</div>
                                    </div>
                                    <div>
                                        <span className="text-sm text-default-500">创建时间</span>
                                        <div className="font-medium">{dayjs(selectedOrder.created_at).format('YYYY-MM-DD HH:mm:ss')}</div>
                                    </div>
                                    {selectedOrder.way && (
                                        <div>
                                            <span className="text-sm text-default-500">支付方式</span>
                                            <div className="font-medium">{selectedOrder.way}</div>
                                        </div>
                                    )}
                                    <div>
                                        <span className="text-sm text-default-500">来源域名</span>
                                        <div className="break-all font-medium">{selectedOrder.source_domain || '历史记录 / 未知来源'}</div>
                                    </div>
                                </div>
                                {selectedOrder.refund_remark && <Alert isVisible color="default" title="退款登记" description={selectedOrder.refund_remark} />}
                                {selectedOrder.remarks && (
                                    <Alert isVisible color="default" variant="flat" title="备注" description={selectedOrder.remarks} />
                                )}
                            </div>
                        )}
                    </ModalBody>
                    <ModalFooter>
                        <Button color="primary" onPress={onViewClose}>
                            关闭
                        </Button>
                    </ModalFooter>
                </ModalContent>
            </Modal>

            {/* 人工补单确认Modal */}
            <Modal isOpen={isFulfillmentOpen} onClose={onFulfillmentClose} size="lg">
                <ModalContent>
                    <ModalHeader className="flex items-center gap-2">
                        <PackageCheck className="w-5 h-5 text-success" />
                        确认一键补单
                    </ModalHeader>
                    <ModalBody className="gap-4">
                        <Alert
                            isVisible
                            color="warning"
                            variant="flat"
                            title="请先核对支付渠道确已到账"
                            description="确认后会立即为该用户开通订单对应套餐，并将订单改为已支付；同一订单不可重复补单。"
                        />
                        <div className="space-y-2 text-sm">
                            <p>订单号：<strong className="break-all">{selectedOrder?.order_id}</strong></p>
                            <p>用户：<strong>{selectedOrder?.user?.email || `用户 #${selectedOrder?.user_id || '-'}`}</strong></p>
                            <p>套餐：<strong>{selectedOrder?.package?.package_name || `套餐 #${selectedOrder?.package_id || '-'}`}</strong></p>
                            <p>实付金额：<strong>{selectedOrder?.paid_amount != null ? `¥${Number(selectedOrder.paid_amount).toFixed(2)}` : '-'}</strong></p>
                        </div>
                    </ModalBody>
                    <ModalFooter>
                        <Button variant="light" onPress={onFulfillmentClose} isDisabled={fulfillmentSubmitting}>取消</Button>
                        <Button color="success" onPress={handleFulfillment} isLoading={fulfillmentSubmitting}>确认补单并开通套餐</Button>
                    </ModalFooter>
                </ModalContent>
            </Modal>

            <Modal isOpen={isRefundOpen} onClose={onRefundClose} size="lg">
                <ModalContent>
                    <ModalHeader>{selectedOrder?.refund_status === 'pending' ? '登记渠道退款完成' : '转为待退款'}</ModalHeader>
                    <ModalBody>
                        <Alert isVisible color="warning" variant="flat" title="仅登记，不会自动退款" description={selectedOrder?.refund_status === 'pending' ? '请核对渠道实际退款结果，再填写凭证。' : '此操作将停止补单，转入人工退款队列。'} />
                        <p className="break-all">订单：{selectedOrder?.order_id} · 实付 ¥{selectedOrder?.paid_amount}</p>
                        <p className="break-all">交易号：{selectedOrder?.trade_no}</p>
                        <Textarea label={selectedOrder?.refund_status === 'pending' ? '退款凭证 / 备注' : '待退款原因'} value={refundRemark} onValueChange={setRefundRemark} minRows={3} isRequired />
                    </ModalBody>
                    <ModalFooter>
                        <Button variant="light" onPress={onRefundClose} isDisabled={refundSubmitting}>取消</Button>
                        <Button color="warning" onPress={handleRefundAction} isLoading={refundSubmitting} isDisabled={!refundRemark.trim()}>{selectedOrder?.refund_status === 'pending' ? '确认已退款' : '登记待退款'}</Button>
                    </ModalFooter>
                </ModalContent>
            </Modal>
            {/* 删除确认Modal */}
            <Modal
                isOpen={isDeleteOpen}
                onClose={onDeleteClose}
                size="md"
            >
                <ModalContent>
                    <ModalHeader className="flex gap-2 items-center text-danger">
                        <Trash2 className="w-5 h-5" />
                        确认删除
                    </ModalHeader>
                    <ModalBody>
                        <p>
                            确定要删除订单 <strong>{selectedOrder?.order_id}</strong> 吗？
                        </p>
                        <p className="text-sm text-default-500">
                            删除后将无法恢复，请谨慎操作。
                        </p>
                    </ModalBody>
                    <ModalFooter>
                        <Button variant="light" onPress={onDeleteClose}>
                            取消
                        </Button>
                        <Button color="danger" onPress={handleDelete}>
                            确认删除
                        </Button>
                    </ModalFooter>
                </ModalContent>
            </Modal>
        </div>
    );
};

export default OrdersManagePage; 
