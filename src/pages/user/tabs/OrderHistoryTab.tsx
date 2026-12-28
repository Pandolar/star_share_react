/**
 * 订单记录Tab页面
 * 显示用户的历史订单记录
 */
import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Card, CardBody, Button, Chip, Input, Spinner, Select, SelectItem, Pagination, Tooltip } from '@heroui/react';
import { motion } from 'framer-motion';
import {
  FileText,
  Search,
  Calendar,
  RefreshCw,
  AlertCircle,
  Filter
} from 'lucide-react';
import { orderUserApi } from '../../../services/userApi';
import { useIsMobile } from '../../../hooks/useIsMobile';
import { MobileOrderHistory } from './MobileOrderHistory';
import { getInvoiceStatusConfig, getOrderStatusConfig, matchesOrder, type OrderInfo, type OrderStatus } from './orderHistory';
import { formatMoney } from '../../../i18n/format';

interface DesktopOrderHistoryProps {
  orders: OrderInfo[];
  loading: boolean;
  error: string;
  fetchOrders: () => Promise<void>;
}

export const OrderHistoryTab: React.FC = () => {
  const { t } = useTranslation('user-orders');
  const isMobile = useIsMobile();
  const [orders, setOrders] = useState<OrderInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>('');

  // 获取订单列表
  const fetchOrders = async () => {
    try {
      setLoading(true);
      setError('');
      const response = await orderUserApi.getOrders();

      if (response.code === 20000) {
        // 确保返回的数据是数组类型
        const ordersData = Array.isArray(response.data) ? response.data : [];
        setOrders(ordersData);
      } else {
        setError(response.msg || t('errors.fetchOrders'));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('errors.network'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders();
  }, []);

  return isMobile
    ? <MobileOrderHistory orders={orders} loading={loading} error={error} onRefresh={fetchOrders} />
    : <DesktopOrderHistory orders={orders} loading={loading} error={error} fetchOrders={fetchOrders} />;
};

function DesktopOrderHistory({ orders, loading, error, fetchOrders }: DesktopOrderHistoryProps) {
  const { t } = useTranslation('user-orders');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<OrderStatus>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;

  const invoiceStatusChip = (order: OrderInfo) => {
    const config = getInvoiceStatusConfig(order);
    const chip = <Chip size="sm" variant="flat" color={config.color}>{config.label}</Chip>;
    return order.invoice_requested && order.invoice_status === 'issued' ? (
      <Tooltip content={t('history.invoiceEmailTip')} placement="top">
        <span className="inline-flex cursor-help">{chip}</span>
      </Tooltip>
    ) : chip;
  };
  // 过滤和搜索订单
  const filteredOrders = useMemo(() => {
    let result = orders;

    // 文本搜索
    if (searchTerm.trim()) {
      const normalizedQuery = searchTerm.toLowerCase();
      result = result.filter(order => matchesOrder(order, normalizedQuery));
    }

    // 状态筛选
    if (statusFilter !== 'all') {
      result = result.filter(order => {
        const statusConfig = getOrderStatusConfig(order.status);
        return statusConfig.filterValue === statusFilter;
      });
    }

    return result;
  }, [orders, searchTerm, statusFilter]);

  // 分页数据
  const paginatedOrders = useMemo(() => {
    const startIndex = (currentPage - 1) * pageSize;
    const endIndex = startIndex + pageSize;
    return filteredOrders.slice(startIndex, endIndex);
  }, [filteredOrders, currentPage]);

  // 统计数据
  const orderStats = useMemo(() => {
    const total = orders.length;
    const completed = orders.filter(order => {
      const config = getOrderStatusConfig(order.status);
      return config.filterValue === 'completed';
    }).length;
    const pending = orders.filter(order => {
      const config = getOrderStatusConfig(order.status);
      return config.filterValue === 'pending';
    }).length;
    const failed = orders.filter(order => {
      const config = getOrderStatusConfig(order.status);
      return config.filterValue === 'failed';
    }).length;

    return { total, completed, pending, failed };
  }, [orders]);

  // 总页数
  const totalPages = Math.ceil(filteredOrders.length / pageSize);

  // 重置筛选
  const resetFilters = () => {
    setSearchTerm('');
    setStatusFilter('all');
    setCurrentPage(1);
  };

  // 状态筛选选项
  const statusOptions = [
    { key: 'all', label: t('status.allOrders') },
    { key: 'completed', label: t('status.completed') },
    { key: 'pending', label: t('status.pending') },
    { key: 'failed', label: t('status.cancelled') },
  ];

  // 当搜索或筛选条件改变时重置到第一页
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, statusFilter]);

  return (
    <motion.div
      initial={false}
      animate={{ opacity: 1 }}
      className="space-y-6"
    >
      {/* 页面标题 */}
      <div className="flex items-center gap-3">
        <div className="w-8 h-8 bg-primary/10 rounded-lg flex items-center justify-center">
          <FileText size={20} className="text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-default-900">{t('history.title')}</h1>
          <p className="text-sm text-default-500 mt-1">{t('history.subtitle')}</p>
        </div>
      </div>

      {/* 筛选工具栏 */}
      <Card>
        <CardBody className="p-6">
          <div className="flex flex-col gap-4">
            {/* 第一行：搜索和筛选 */}
            <div className="flex flex-col sm:flex-row gap-4">
              <div className="flex-1">
                <Input
                  placeholder={t('history.searchPlaceholder')}
                  startContent={<Search size={16} />}
                  variant="bordered"
                  value={searchTerm}
                  onValueChange={setSearchTerm}
                />
              </div>
              <div className="flex gap-2">
                <Select
                  placeholder={t('history.filterStatusPlaceholder')}
                  selectedKeys={[statusFilter]}
                  onSelectionChange={(keys) => {
                    const selectedKey = Array.from(keys)[0] as OrderStatus;
                    setStatusFilter(selectedKey || 'all');
                  }}
                  className="w-40"
                  startContent={<Filter size={16} />}
                  variant="bordered"
                >
                  {statusOptions.map((option) => (
                    <SelectItem key={option.key}>
                      {option.label}
                    </SelectItem>
                  ))}
                </Select>
                <Button
                  variant="bordered"
                  startContent={<RefreshCw size={16} />}
                  onPress={fetchOrders}
                  isLoading={loading}
                >
                  {t('actions.refresh')}
                </Button>
              </div>
            </div>

            {/* 第二行：快捷筛选和重置 */}
            {(searchTerm || statusFilter !== 'all') && (
              <div className="flex items-center gap-2 text-sm">
                <span className="text-default-500">{t('history.currentFilters')}</span>
                {searchTerm && (
                  <Chip size="sm" variant="flat" onClose={() => setSearchTerm('')}>
                    {t('history.searchChip', { query: searchTerm })}
                  </Chip>
                )}
                {statusFilter !== 'all' && (
                  <Chip size="sm" variant="flat" onClose={() => setStatusFilter('all')}>
                    {t('history.statusChip', { status: statusOptions.find(opt => opt.key === statusFilter)?.label })}
                  </Chip>
                )}
                <Button size="sm" variant="light" onPress={resetFilters}>
                  {t('actions.clearAll')}
                </Button>
              </div>
            )}
          </div>
        </CardBody>
      </Card>

      {/* 订单统计 */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card
          className={`cursor-pointer transition-all hover:shadow-md ${statusFilter === 'all' ? 'ring-2 ring-primary' : ''}`}
          onPress={() => setStatusFilter('all')}
        >
          <CardBody className="p-4 text-center">
            <div className="text-2xl font-bold text-primary mb-1">{orderStats.total}</div>
            <div className="text-sm text-default-500">{t('stats.total')}</div>
          </CardBody>
        </Card>
        <Card
          className={`cursor-pointer transition-all hover:shadow-md ${statusFilter === 'completed' ? 'ring-2 ring-success' : ''}`}
          onPress={() => setStatusFilter('completed')}
        >
          <CardBody className="p-4 text-center">
            <div className="text-2xl font-bold text-success mb-1">{orderStats.completed}</div>
            <div className="text-sm text-default-500">{t('status.completed')}</div>
          </CardBody>
        </Card>
        <Card
          className={`cursor-pointer transition-all hover:shadow-md ${statusFilter === 'pending' ? 'ring-2 ring-warning' : ''}`}
          onPress={() => setStatusFilter('pending')}
        >
          <CardBody className="p-4 text-center">
            <div className="text-2xl font-bold text-warning mb-1">{orderStats.pending}</div>
            <div className="text-sm text-default-500">{t('status.pending')}</div>
          </CardBody>
        </Card>
        <Card
          className={`cursor-pointer transition-all hover:shadow-md ${statusFilter === 'failed' ? 'ring-2 ring-danger' : ''}`}
          onPress={() => setStatusFilter('failed')}
        >
          <CardBody className="p-4 text-center">
            <div className="text-2xl font-bold text-danger mb-1">{orderStats.failed}</div>
            <div className="text-sm text-default-500">{t('status.cancelled')}</div>
          </CardBody>
        </Card>
      </div>

      {/* 加载状态 */}
      {loading && (
        <Card>
          <CardBody className="p-6">
            <div className="flex items-center justify-center py-12">
              <Spinner size="lg" color="primary" />
              <span className="ml-3 text-default-600">{t('state.loading')}</span>
            </div>
          </CardBody>
        </Card>
      )}

      {/* 错误状态 */}
      {error && (
        <Card>
          <CardBody className="p-6">
            <div className="flex items-start gap-4 p-6 bg-danger/10 rounded-lg">
              <AlertCircle size={20} className="text-danger flex-shrink-0 mt-1" />
              <div>
                <h3 className="font-semibold text-danger mb-2">{t('state.loadFailed')}</h3>
                <p className="text-default-600 text-sm">{error}</p>
                <button
                  onClick={fetchOrders}
                  className="mt-3 text-sm text-primary hover:text-primary-600 underline"
                >
                  {t('actions.retry')}
                </button>
              </div>
            </div>
          </CardBody>
        </Card>
      )}

      {/* 订单列表 */}
      {!loading && !error && (
        <>
          {/* 结果统计 */}
          {filteredOrders.length > 0 && (
            <div className="flex justify-between items-center text-sm text-default-500">
              <span>
                {t('history.resultCount', { count: filteredOrders.length })}
                {filteredOrders.length !== orders.length && t('history.resultFiltered', { total: orders.length })}
              </span>
              <span>
                {t('history.pageInfo', { page: currentPage, totalPages })}
              </span>
            </div>
          )}

          {paginatedOrders.length > 0 ? (
            <div className="space-y-4">
              {paginatedOrders.map((order, index) => {
                const statusConfig = getOrderStatusConfig(order.status);
                const StatusIcon = statusConfig.icon;

                return (
                  <motion.div
                    key={order.order_id}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: index * 0.05 }}
                  >
                    <Card className="hover:shadow-md transition-shadow">
                      <CardBody className="p-6">
                        <div className="flex flex-col lg:flex-row items-start lg:items-center gap-4">
                          <div className="flex-1 space-y-2">
                            <div className="flex items-center gap-3 flex-wrap">
                              <h3 className="font-semibold text-default-900 break-all">
                                {order.is_cdk ? t('order.cdkRedeem') : order.order_id}
                              </h3>
                              <Chip
                                size="sm"
                                color={statusConfig.color}
                                variant="flat"
                                startContent={<StatusIcon size={14} />}
                              >
                                {statusConfig.text}
                              </Chip>
                            </div>

                            <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
                              <div className="flex items-center gap-2 text-default-600">
                                <Calendar size={16} />
                                <span>{order.created_at}</span>
                              </div>
                              <div className="font-medium text-default-900">{order.package_name}</div>
                              {!order.is_cdk && order.paid_amount != null && (
                                <div className="font-medium text-success">
                                  {t('order.paidAmount', { amount: formatMoney(order.paid_amount) })}
                                </div>
                              )}
                            </div>
                            {!order.is_cdk && (
                              <div className="space-y-1.5">
                                <div className="flex flex-wrap items-center gap-2">{invoiceStatusChip(order)}</div>
                                {order.invoice_requested && order.invoice_status === 'on_hold' && (
                                  <p className="text-xs text-default-500">{t('invoiceNote.onHold')}</p>
                                )}
                                {(order.invoice_status === 'pending_issue' || order.invoice_status === 'processing') && (
                                  <p className="text-xs text-default-500">
                                    {t('invoiceNote.deliveryEstimate', { days: order.invoice_delivery_workdays || 7 })}
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </CardBody>
                    </Card>
                  </motion.div>
                );
              })}
            </div>
          ) : (
            <div className="text-center py-12 text-default-400">
              <FileText size={48} className="mx-auto mb-4 opacity-50" />
              <p>
                {searchTerm || statusFilter !== 'all'
                  ? t('history.noMatch')
                  : t('history.empty')
                }
              </p>
              {(searchTerm || statusFilter !== 'all') && (
                <Button
                  variant="light"
                  size="sm"
                  className="mt-2"
                  onPress={resetFilters}
                >
                  {t('actions.clearFilters')}
                </Button>
              )}
            </div>
          )}

          {/* 分页组件 */}
          {totalPages > 1 && (
            <div className="flex justify-center">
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
        </>
      )}
    </motion.div>
  );
}