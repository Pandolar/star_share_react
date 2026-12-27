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
    Checkbox,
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
    NumberInput,
    useDisclosure,
    Card,
    CardBody,
    CardHeader,
    Textarea,
    Select,
    SelectItem,
    Snippet,
    Spinner,
    Divider,
} from '@heroui/react';
import {
    Search,
    Plus,
    MoreVertical,
    Edit,
    Trash2,
    Eye,
    CreditCard,
    Filter,
    RefreshCw,
    Gift,
    Copy,
    Package,
    Download,
    Ban,
    CheckCircle,
    Clock,
} from 'lucide-react';
import dayjs from 'dayjs';
import adminApiService from '../../services/adminApi';
import { CDK, CreateCDKRequest, UpdateCDKRequest, CDKQueryParams, Package as PackageType, SourceDomainStats } from '../../types/admin';
import { showToast } from '../../components/Toast';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import { AdminPageTitle } from '../../admin/ui';
import { AdminDatePicker } from '../../admin/date';

const statusOptions = [
    { key: 'all', label: '全部状态' },
    { key: 'unused', label: '未使用' },
    { key: 'used', label: '已使用' },
    { key: 'disabled', label: '已停用' },
];

interface CDKUsageRecord {
    id?: number;
    created_at?: string;
    user_id?: number;
    user_email_masked?: string;
    source_domain?: string | null;
    ip_address?: string | null;
    user_agent?: string | null;
    [key: string]: unknown;
}

interface OverviewStats {
    total: number;
    available: number;
    used: number;
    expired: number;
}

interface ConfirmState {
    title: string;
    description: React.ReactNode;
    confirmLabel: string;
    color: 'primary' | 'danger' | 'warning';
    action: () => Promise<void>;
}

const emptyStats: OverviewStats = { total: 0, available: 0, used: 0, expired: 0 };

const getDisplayStatus = (cdk: CDK): 'unused' | 'used' | 'disabled' | 'expired' => {
    if (cdk.status === 'unused' && cdk.expires_at && dayjs(cdk.expires_at).isBefore(dayjs())) {
        return 'expired';
    }
    return cdk.status;
};

const statusColorMap: Record<string, 'success' | 'default' | 'warning' | 'danger'> = {
    unused: 'success',
    used: 'default',
    expired: 'warning',
    disabled: 'danger',
};

const statusLabelMap: Record<string, string> = {
    unused: '未使用',
    used: '已使用',
    expired: '已过期',
    disabled: '已停用',
};

/**
 * CDK管理页面
 * 概览（统计卡）+ 筛选 + 列表 + 详情，保留原有的生成、编辑、导出、复制、批量等能力。
 */
const CDKManagePage: React.FC = () => {
    const { can } = useAdminAuth();
    const canCreate = can('cdk.create');
    const canUpdate = can('cdk.update');
    const canDelete = can('cdk.delete');
    const canExport = can('cdk.export');

    // 列表与筛选
    const [cdks, setCDKs] = useState<CDK[]>([]);
    const [loading, setLoading] = useState(false);
    const [searchInput, setSearchInput] = useState('');
    const [searchQuery, setSearchQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState<string>('all');
    const [packageFilter, setPackageFilter] = useState<string>('all');
    const [distributorFilter, setDistributorFilter] = useState<string>('all');
    const [sourceDomainFilter, setSourceDomainFilter] = useState('');
    const [dateFrom, setDateFrom] = useState('');
    const [dateTo, setDateTo] = useState('');
    const [currentPage, setCurrentPage] = useState(1);
    const [pageSize, setPageSize] = useState<number>(10);
    const [totalPages, setTotalPages] = useState(1);
    const [total, setTotal] = useState(0);

    // 选项与统计
    const [packages, setPackages] = useState<PackageType[]>([]);
    const [packagesLoading, setPackagesLoading] = useState(false);
    const [packagesError, setPackagesError] = useState('');
    const [distributors, setDistributors] = useState<Array<{ id: number; username: string }>>([]);
    const [sourceStats, setSourceStats] = useState<SourceDomainStats | null>(null);
    const [stats, setStats] = useState<OverviewStats>(emptyStats);

    // 选择与操作
    const [crossPageSelection, setCrossPageSelection] = useState<Map<number, string>>(new Map());
    const [selectedCDK, setSelectedCDK] = useState<CDK | null>(null);
    const [usageLogs, setUsageLogs] = useState<CDKUsageRecord[]>([]);
    const [usageLoading, setUsageLoading] = useState(false);
    const [confirmLoading, setConfirmLoading] = useState(false);
    const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);

    // 表单
    const [formData, setFormData] = useState<Partial<CreateCDKRequest & UpdateCDKRequest>>({});
    // 生成CDK使用独立表单：数量/有效期按字符串保存，提交时再严格解析，避免受控数值组件丢值。
    const [createForm, setCreateForm] = useState<{ number: string; expires_days: string; package_id?: number; distributor_id: number | null; redeem_scope: 'platform' | 'public_white' | 'distributor' | ''; remarks: string }>({
        number: '', expires_days: '', package_id: undefined, distributor_id: null, redeem_scope: 'platform', remarks: '',
    });

    // Modal控制
    const { isOpen: isCreateOpen, onOpen: onCreateOpen, onClose: onCreateClose } = useDisclosure();
    const { isOpen: isEditOpen, onOpen: onEditOpen, onClose: onEditClose } = useDisclosure();
    const { isOpen: isViewOpen, onOpen: onViewOpen, onClose: onViewClose } = useDisclosure();

    // 获取套餐列表（用于生成CDK、套餐筛选）
    const fetchPackages = useCallback(async () => {
        setPackagesLoading(true);
        setPackagesError('');
        try {
            const response = await adminApiService.getPackages({ current_page: 1, page_size: 1000 });
            if (response.code !== 20000) throw new Error(response.msg || '获取套餐选项失败');
            const list = Array.isArray(response.data) ? response.data : [];
            setPackages(list);
            if (!list.length) setPackagesError('后端没有返回任何套餐，请先在「套餐管理」创建套餐');
            return list.length > 0;
        } catch (error) {
            setPackages([]);
            setPackagesError(error instanceof Error ? error.message : '获取套餐选项失败');
            return false;
        } finally {
            setPackagesLoading(false);
        }
    }, []);

    // 获取分销商列表（用于生成CDK时选择归属、筛选）
    const fetchDistributors = useCallback(async () => {
        try {
            const response = await adminApiService.getDistributors({ current_page: 1, page_size: 1000 });
            if (response.code === 20000) {
                const data = Array.isArray(response.data) ? response.data : (response.data?.list || []);
                setDistributors(data.map((d: any) => ({ id: d.id, username: d.username })));
            }
        } catch {
            showToast('获取分销商选项失败', 'error');
        }
    }, []);

    // 概览统计：复用列表接口的 total 做精确计数，已过期不计入可用
    const fetchStats = useCallback(async () => {
        try {
            const [all, unused, used, expired] = await Promise.all([
                adminApiService.getCDKs({ current_page: 1, page_size: 1 }),
                adminApiService.getCDKs({ current_page: 1, page_size: 1, status: 'unused' }),
                adminApiService.getCDKs({ current_page: 1, page_size: 1, status: 'used' }),
                adminApiService.getCDKs({ current_page: 1, page_size: 1, is_expired: true }),
            ]);
            if ([all, unused, used, expired].some((res) => res.code !== 20000)) return;
            const expiredCount = Number(expired.total) || 0;
            const unusedCount = Number(unused.total) || 0;
            setStats({
                total: Number(all.total) || 0,
                used: Number(used.total) || 0,
                expired: expiredCount,
                available: Math.max(0, unusedCount - expiredCount),
            });
        } catch {
            // 概览失败不阻断列表
        }
    }, []);

    const fetchSourceStats = useCallback(async () => {
        try {
            const response = await adminApiService.getCDKSourceStats();
            if (response.code === 20000) setSourceStats(response.data);
        } catch {
            // 忽略来源统计失败
        }
    }, []);

    // 获取CDK列表
    const fetchCDKs = useCallback(async () => {
        setLoading(true);
        try {
            const params: CDKQueryParams = {
                current_page: currentPage,
                page_size: pageSize,
            };

            if (searchQuery.trim()) params.querystring = searchQuery.trim();
            if (statusFilter !== 'all') params.status = statusFilter as 'used' | 'unused' | 'disabled';
            if (packageFilter !== 'all') params.package_id = Number(packageFilter);
            if (distributorFilter !== 'all') {
                params.distributor_id = distributorFilter === 'self' ? 0 : Number(distributorFilter);
            }
            if (sourceDomainFilter.trim()) params.source_domain = sourceDomainFilter.trim().toLowerCase();
            if (dateFrom || dateTo) {
                const start = `${dateFrom || '2000-01-01'} 00:00:00`;
                const end = `${dateTo || '2099-12-31'} 23:59:59`;
                params.created_at = `${start},${end}`;
            }

            const response = await adminApiService.getCDKs(params);

            if (response.code === 20000) {
                setCDKs(Array.isArray(response.data) ? response.data : []);
                const totalNum = Number(response.total) || 0;
                const nextTotalPages = Math.max(1, Math.ceil(totalNum / pageSize));
                setTotal(totalNum);
                setTotalPages(nextTotalPages);
                if (currentPage > nextTotalPages) setCurrentPage(nextTotalPages);
            } else {
                setCDKs([]);
                setTotal(0);
                setTotalPages(1);
                showToast(response.msg || '获取CDK列表失败', 'error');
            }
        } catch {
            setCDKs([]);
            setTotal(0);
            setTotalPages(1);
            showToast('获取CDK列表失败', 'error');
        } finally {
            setLoading(false);
        }
    }, [currentPage, searchQuery, statusFilter, packageFilter, distributorFilter, sourceDomainFilter, dateFrom, dateTo, pageSize]);

    const refreshAll = useCallback(() => {
        void fetchCDKs();
        void fetchStats();
    }, [fetchCDKs, fetchStats]);

    // 初始化筛选选项与概览
    useEffect(() => {
        void fetchPackages();
        void fetchDistributors();
        void fetchStats();
        void fetchSourceStats();
    }, [fetchPackages, fetchDistributors, fetchStats, fetchSourceStats]);

    // 列表条件变化时刷新
    useEffect(() => {
        void fetchCDKs();
    }, [fetchCDKs]);

    const handleSearch = () => {
        const nextQuery = searchInput.trim();
        if (currentPage === 1 && searchQuery === nextQuery) {
            refreshAll();
            return;
        }
        setCurrentPage(1);
        setSearchQuery(nextQuery);
    };

    const handleReset = () => {
        setSearchInput('');
        setSearchQuery('');
        setStatusFilter('all');
        setPackageFilter('all');
        setDistributorFilter('all');
        setSourceDomainFilter('');
        setDateFrom('');
        setDateTo('');
        setCurrentPage(1);
    };

    const handleRefresh = () => {
        refreshAll();
        void fetchSourceStats();
    };

    // 跨页选择
    const toggleCurrentPageSelection = (isSelected: boolean) => {
        setCrossPageSelection((current) => {
            const next = new Map(current);
            cdks.forEach((cdk) => {
                if (isSelected) next.set(cdk.id, cdk.cdk);
                else next.delete(cdk.id);
            });
            return next;
        });
    };

    const toggleCDKSelection = (cdk: CDK, isSelected: boolean) => {
        setCrossPageSelection((current) => {
            const next = new Map(current);
            if (isSelected) next.set(cdk.id, cdk.cdk);
            else next.delete(cdk.id);
            return next;
        });
    };

    const selectedOnCurrentPage = cdks.reduce(
        (count, cdk) => count + Number(crossPageSelection.has(cdk.id)),
        0,
    );
    const isCurrentPageSelected = cdks.length > 0 && selectedOnCurrentPage === cdks.length;
    const isCurrentPagePartiallySelected = selectedOnCurrentPage > 0 && !isCurrentPageSelected;

    // 导出CDK（mode: full=完整, distribute=分发）
    const handleExport = async (mode: 'full' | 'distribute') => {
        try {
            const params: {
                mode: 'full' | 'distribute';
                status?: string;
                distributor_id?: number | null;
            } = { mode };
            if (statusFilter !== 'all') params.status = statusFilter;
            if (distributorFilter !== 'all') {
                params.distributor_id = distributorFilter === 'self' ? 0 : Number(distributorFilter);
            }
            const blob = await adminApiService.exportCDKs(params);
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `cdk_export_${mode}_${dayjs().format('YYYYMMDD_HHmmss')}.csv`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            window.URL.revokeObjectURL(url);
            showToast('导出成功', 'success');
        } catch {
            showToast('导出失败', 'error');
        }
    };

    // 复制CDK到剪贴板
    const handleCopyCDK = async (cdk: string) => {
        try {
            await navigator.clipboard.writeText(cdk);
            showToast('CDK已复制到剪贴板', 'success');
        } catch {
            showToast('复制失败', 'error');
        }
    };

    // 复制选中的CDK（跨页选择）
    const handleCopySelectedCDKs = async () => {
        try {
            if (crossPageSelection.size === 0) {
                showToast('请先选择需要复制的CDK', 'warning');
                return;
            }
            const text = Array.from(crossPageSelection.values()).join('\n');
            await navigator.clipboard.writeText(text);
            showToast(`已复制 ${crossPageSelection.size} 个CDK`, 'success');
        } catch {
            showToast('复制失败', 'error');
        }
    };

    // 复制全部筛选结果（跨所有页）
    const handleCopyAllFiltered = async () => {
        try {
            const params: CDKQueryParams = { page_size: 99999 };
            if (searchQuery.trim()) params.querystring = searchQuery.trim();
            if (statusFilter !== 'all') params.status = statusFilter as CDKQueryParams['status'];
            if (packageFilter !== 'all') params.package_id = Number(packageFilter);
            if (distributorFilter !== 'all') {
                params.distributor_id = distributorFilter === 'self' ? 0 : Number(distributorFilter);
            }
            const response = await adminApiService.getCDKs(params);
            if (response.code === 20000) {
                const list = Array.isArray(response.data) ? response.data : [];
                if (list.length === 0) {
                    showToast('当前筛选条件下无CDK', 'warning');
                    return;
                }
                const text = list.map((c) => c.cdk).join('\n');
                await navigator.clipboard.writeText(text);
                showToast(`已复制全部 ${list.length} 个CDK`, 'success');
            } else {
                showToast(response.msg || '获取CDK列表失败', 'error');
            }
        } catch {
            showToast('复制失败', 'error');
        }
    };

    // 导出为 .txt 文件：只导出当前筛选条件下的当前页
    const handleExportTxt = () => {
        try {
            if (cdks.length === 0) {
                showToast('当前页没有可导出的CDK', 'warning');
                return;
            }
            const text = cdks.map((cdk) => cdk.cdk).join('\n');
            const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `cdk_export_page_${currentPage}_${dayjs().format('YYYYMMDD_HHmmss')}.txt`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            showToast(`已导出当前页 ${cdks.length} 个CDK`, 'success');
        } catch {
            showToast('导出失败', 'error');
        }
    };

    // 批量生成CDK
    const openCreate = () => {
        setCreateForm({ number: '', expires_days: '', package_id: undefined, distributor_id: null, redeem_scope: 'platform', remarks: '' });
        onCreateOpen();
        void fetchPackages();
    };

    const digitsOnly = (value: string) => value.replace(/[^0-9]/g, '');

    const handleCreate = async () => {
        try {
            const countText = createForm.number.trim();
            const count = Number(countText);
            const expiresText = createForm.expires_days.trim();
            const expiresDays = expiresText === '' ? 0 : Number(expiresText);
            if (!countText) { showToast('请填写生成数量', 'warning'); return; }
            if (!Number.isInteger(count) || count < 1 || count > 10000) { showToast('生成数量必须是 1-10000 的整数', 'warning'); return; }
            if (!Number.isInteger(expiresDays) || expiresDays < 0) { showToast('有效期必须是大于等于 0 的整数', 'warning'); return; }
            if (!createForm.package_id) { showToast('请选择关联套餐', 'warning'); return; }
            if (!packages.length) { showToast(packagesError || '套餐列表为空，请先刷新套餐', 'warning'); return; }
            const createData = {
                number: count,
                package_id: createForm.package_id,
                expires_days: expiresDays,
                distributor_id: createForm.distributor_id,
                redeem_scope: createForm.redeem_scope || undefined,
                remarks: createForm.remarks.trim() || undefined,
            } as CreateCDKRequest & { redeem_scope?: string };

            const response = await adminApiService.createCDKs(createData);
            if (response.code === 20000) {
                const createdCount = response.data?.count || createData.number;
                const batchId = response.data?.batch_id || '';
                showToast(`成功生成 ${createdCount} 个CDK${batchId ? `（批次：${batchId}）` : ''}`, 'success');
                onCreateClose();
                refreshAll();
                setCreateForm({ number: '', expires_days: '', package_id: undefined, distributor_id: null, redeem_scope: 'platform', remarks: '' });
            } else {
                showToast(response.msg || '生成CDK失败', 'error');
            }
        } catch (error) {
            showToast(error instanceof Error ? error.message : '生成CDK失败', 'error');
        }
    };

    // 单条状态切换（停用 / 启用）
    const setCDKStatus = async (cdk: CDK, status: 'unused' | 'disabled') => {
        try {
            const response = await adminApiService.updateCDK({ id: cdk.id, status });
            if (response.code === 20000) {
                showToast(status === 'disabled' ? '已停用该CDK' : '已启用该CDK', 'success');
                setSelectedCDK((current) => (current && current.id === cdk.id ? { ...current, status } : current));
                refreshAll();
            } else {
                showToast(response.msg || '操作失败', 'error');
            }
        } catch {
            showToast('操作失败', 'error');
        }
    };

    // 编辑CDK
    const openEditModal = (cdk: CDK) => {
        setSelectedCDK(cdk);
        setFormData({
            status: cdk.status,
            remarks: cdk.remarks || '',
        });
        onEditOpen();
    };

    const handleEdit = async () => {
        try {
            if (!selectedCDK) return;
            const updateData = { id: selectedCDK.id, ...formData } as UpdateCDKRequest;
            const response = await adminApiService.updateCDK(updateData);
            if (response.code === 20000) {
                showToast('更新CDK成功', 'success');
                onEditClose();
                refreshAll();
                setFormData({});
                setSelectedCDK(null);
            } else {
                showToast(response.msg || '更新CDK失败', 'error');
            }
        } catch {
            showToast('更新CDK失败', 'error');
        }
    };

    // 删除CDK
    const deleteCDKById = async (cdk: CDK) => {
        try {
            const response = await adminApiService.deleteCDK(cdk.id);
            if (response.code === 20000) {
                showToast('删除CDK成功', 'success');
                setCrossPageSelection((current) => {
                    const next = new Map(current);
                    next.delete(cdk.id);
                    return next;
                });
                onViewClose();
                refreshAll();
                setSelectedCDK(null);
            } else {
                showToast(response.msg || '删除CDK失败', 'error');
            }
        } catch {
            showToast('删除CDK失败', 'error');
        }
    };

    const openDeleteConfirm = (cdk: CDK) => {
        setConfirmState({
            title: '确认删除',
            description: (
                <p>
                    确定要删除CDK <strong className="break-all">{cdk.cdk}</strong> 吗？删除后将无法恢复。
                </p>
            ),
            confirmLabel: '确认删除',
            color: 'danger',
            action: () => deleteCDKById(cdk),
        });
    };

    // 批量停用选中
    const openBatchDisableConfirm = () => {
        const ids = Array.from(crossPageSelection.keys());
        if (!ids.length) return;
        setConfirmState({
            title: '批量停用',
            description: <p>确定要停用选中的 <strong>{ids.length}</strong> 个CDK吗？停用后将无法被兑换。</p>,
            confirmLabel: '确认停用',
            color: 'warning',
            action: async () => {
                try {
                    const results = await Promise.all(ids.map((id) => adminApiService.updateCDK({ id, status: 'disabled' })));
                    const failed = results.filter((res) => res.code !== 20000).length;
                    if (failed === 0) {
                        showToast(`已停用 ${ids.length} 个CDK`, 'success');
                        setCrossPageSelection(new Map());
                    } else {
                        showToast(`已停用 ${ids.length - failed} 个，失败 ${failed} 个`, 'error');
                    }
                    refreshAll();
                } catch {
                    showToast('批量停用失败', 'error');
                }
            },
        });
    };

    // 批量删除选中
    const openBatchDeleteConfirm = () => {
        const ids = Array.from(crossPageSelection.keys());
        if (!ids.length) return;
        setConfirmState({
            title: '批量删除',
            description: <p>确定要删除选中的 <strong>{ids.length}</strong> 个CDK吗？删除后将无法恢复。</p>,
            confirmLabel: '确认删除',
            color: 'danger',
            action: async () => {
                try {
                    const response = await adminApiService.deleteCDKs({ ids });
                    if (response.code === 20000) {
                        showToast(`已删除 ${ids.length} 个CDK`, 'success');
                        setCrossPageSelection(new Map());
                    } else {
                        showToast(response.msg || '批量删除失败', 'error');
                    }
                    refreshAll();
                } catch {
                    showToast('批量删除失败', 'error');
                }
            },
        });
    };

    const runConfirm = async () => {
        if (!confirmState) return;
        setConfirmLoading(true);
        try {
            await confirmState.action();
            setConfirmState(null);
        } finally {
            setConfirmLoading(false);
        }
    };

    // 详情：点行打开，并加载兑换记录
    const openDetail = (cdk: CDK) => {
        setSelectedCDK(cdk);
        setUsageLogs([]);
        onViewOpen();
        void fetchUsageLogs(cdk.id);
    };

    const fetchUsageLogs = async (cdkId: number) => {
        setUsageLoading(true);
        try {
            const response = await adminApiService.getCDKUsageLog({ cdk_id: cdkId, page: 1, page_size: 20 });
            setUsageLogs(response.code === 20000 && Array.isArray(response.data) ? response.data : []);
        } catch {
            setUsageLogs([]);
        } finally {
            setUsageLoading(false);
        }
    };

    const renderStatusChip = (cdk: CDK) => {
        const status = getDisplayStatus(cdk);
        return (
            <Chip color={statusColorMap[status]} variant="flat" size="sm">
                {statusLabelMap[status]}
            </Chip>
        );
    };

    const renderRowActions = (cdk: CDK) => (
        <Dropdown>
            <DropdownTrigger>
                <Button isIconOnly variant="light" size="sm" aria-label="CDK操作">
                    <MoreVertical className="w-4 h-4" />
                </Button>
            </DropdownTrigger>
            <DropdownMenu
                aria-label="CDK操作"
                disabledKeys={[...(!canUpdate ? ['edit', 'toggle'] : []), ...(!canDelete ? ['delete'] : [])]}
            >
                <DropdownItem key="view" startContent={<Eye className="w-4 h-4" />} onPress={() => openDetail(cdk)}>
                    查看详情
                </DropdownItem>
                <DropdownItem key="copy" startContent={<Copy className="w-4 h-4" />} onPress={() => void handleCopyCDK(cdk.cdk)}>
                    复制CDK
                </DropdownItem>
                <DropdownItem key="edit" startContent={<Edit className="w-4 h-4" />} onPress={() => openEditModal(cdk)}>
                    编辑
                </DropdownItem>
                <DropdownItem
                    key="toggle"
                    startContent={cdk.status === 'disabled' ? <CheckCircle className="w-4 h-4" /> : <Ban className="w-4 h-4" />}
                    onPress={() => void setCDKStatus(cdk, cdk.status === 'disabled' ? 'unused' : 'disabled')}
                >
                    {cdk.status === 'disabled' ? '启用' : '停用'}
                </DropdownItem>
                <DropdownItem
                    key="delete"
                    color="danger"
                    startContent={<Trash2 className="w-4 h-4" />}
                    onPress={() => openDeleteConfirm(cdk)}
                >
                    删除
                </DropdownItem>
            </DropdownMenu>
        </Dropdown>
    );

    const statCards = [
        { key: 'total', label: 'CDK 总数', value: stats.total, icon: <CreditCard className="w-5 h-5" />, accent: 'text-primary', bg: 'bg-primary/10' },
        { key: 'available', label: '可用', value: stats.available, icon: <CheckCircle className="w-5 h-5" />, accent: 'text-success', bg: 'bg-success/10' },
        { key: 'used', label: '已使用', value: stats.used, icon: <Gift className="w-5 h-5" />, accent: 'text-default-600', bg: 'bg-default-100' },
        { key: 'expired', label: '已过期', value: stats.expired, icon: <Clock className="w-5 h-5" />, accent: 'text-warning', bg: 'bg-warning/10' },
    ];

    return (
        <div className="space-y-6">
            <AdminPageTitle title="CDK管理" description="管理兑换卡密的生成、状态、来源与使用记录。" icon={<CreditCard className="mr-2 inline-block h-6 w-6 text-primary" />} />

            {/* 概览统计 */}
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                {statCards.map((item) => (
                    <Card key={item.key} shadow="sm">
                        <CardBody className="flex flex-row items-center gap-4">
                            <div className={`rounded-large p-3 ${item.bg} ${item.accent}`}>{item.icon}</div>
                            <div className="min-w-0">
                                <p className="text-sm text-default-500">{item.label}</p>
                                <p className={`text-2xl font-semibold ${item.accent}`}>{item.value}</p>
                            </div>
                        </CardBody>
                    </Card>
                ))}
            </div>

            {/* 兑换来源 */}
            {sourceStats && (
                <div className="flex flex-wrap items-center gap-2 text-sm text-default-600">
                    <span>兑换来源（共 {sourceStats.total} 次）：</span>
                    {sourceStats.domains.length === 0 && <span className="text-default-400">暂无记录</span>}
                    {sourceStats.domains.slice(0, 5).map((item) => (
                        <Chip key={item.label} size="sm" variant="flat">
                            {item.label} {item.count}
                        </Chip>
                    ))}
                </div>
            )}

            {/* 筛选条件 */}
            <Card shadow="sm">
                <CardHeader className="pb-1">
                    <div className="flex items-center gap-2">
                        <Filter className="w-4 h-4" />
                        <span className="font-medium">筛选条件</span>
                        <span className="text-xs font-normal text-default-400">支持组合筛选，回车直接搜索</span>
                    </div>
                </CardHeader>
                <CardBody className="pt-2">
                    <div className="admin-filter-grid">
                        <Input
                            size="sm"
                            className="admin-filter-search"
                            aria-label="搜索卡密 订单号 备注"
                            placeholder="搜索卡密 / 订单号 / 备注"
                            value={searchInput}
                            onValueChange={setSearchInput}
                            startContent={<Search className="w-4 h-4 text-default-400" />}
                            onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                        />
                        <Select
                            size="sm"
                            aria-label="状态筛选"
                            placeholder="选择状态"
                            selectedKeys={[statusFilter]}
                            onSelectionChange={(keys) => {
                                setStatusFilter(String(Array.from(keys)[0] || 'all'));
                                setCurrentPage(1);
                            }}
                        >
                            {statusOptions.map((option) => (
                                <SelectItem key={option.key}>{option.label}</SelectItem>
                            ))}
                        </Select>
                        <Select
                            size="sm"
                            aria-label="套餐筛选"
                            placeholder="选择套餐"
                            selectedKeys={[packageFilter]}
                            onSelectionChange={(keys) => {
                                setPackageFilter(String(Array.from(keys)[0] || 'all'));
                                setCurrentPage(1);
                            }}
                            isDisabled={packagesLoading}
                        >
                            {[
                                <SelectItem key="all">全部套餐</SelectItem>,
                                ...packages.map((pkg) => (
                                    <SelectItem key={String(pkg.id)}>{pkg.package_name}</SelectItem>
                                )),
                            ]}
                        </Select>
                        <Select
                            size="sm"
                            aria-label="所属代理筛选"
                            placeholder="选择所属代理"
                            selectedKeys={[distributorFilter]}
                            onSelectionChange={(keys) => {
                                setDistributorFilter(String(Array.from(keys)[0] || 'all'));
                                setCurrentPage(1);
                            }}
                        >
                            {[
                                <SelectItem key="all">全部代理</SelectItem>,
                                <SelectItem key="self">自营</SelectItem>,
                                ...distributors.map((d) => (
                                    <SelectItem key={String(d.id)}>{d.username}</SelectItem>
                                )),
                            ]}
                        </Select>
                        <AdminDatePicker
                            aria-label="开始日期"
                            label="创建开始"
                            value={dateFrom}
                            onValueChange={(value) => { setDateFrom(value); setCurrentPage(1); }}
                        />
                        <AdminDatePicker
                            aria-label="结束日期"
                            label="创建结束"
                            value={dateTo}
                            onValueChange={(value) => { setDateTo(value); setCurrentPage(1); }}
                        />
                        <Input
                            size="sm"
                            aria-label="兑换来源域名"
                            placeholder="筛选兑换来源域名"
                            value={sourceDomainFilter}
                            onValueChange={(value) => { setSourceDomainFilter(value); setCurrentPage(1); }}
                        />
                        <div className="admin-filter-actions">
                            <Button size="sm" color="primary" onPress={handleSearch} startContent={<Search className="w-4 h-4" />}>
                                搜索
                            </Button>
                            <Button size="sm" variant="bordered" onPress={handleReset} startContent={<RefreshCw className="w-4 h-4" />}>
                                重置
                            </Button>
                        </div>
                    </div>
                </CardBody>
            </Card>

            {/* 操作栏 */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-2 text-sm text-default-600">
                    <span>共 {total} 个CDK</span>
                    {crossPageSelection.size > 0 && (
                        <Chip size="sm" color="primary" variant="flat">已选 {crossPageSelection.size}</Chip>
                    )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <Button variant="bordered" startContent={<RefreshCw className="w-4 h-4" />} onPress={handleRefresh}>
                        刷新
                    </Button>
                    {canExport && crossPageSelection.size > 0 && (
                        <Button variant="flat" color="primary" startContent={<Copy className="w-4 h-4" />} onPress={() => void handleCopySelectedCDKs()}>
                            复制选中
                        </Button>
                    )}
                    {canExport && (
                        <Dropdown>
                            <DropdownTrigger>
                                <Button variant="flat" startContent={<Download className="w-4 h-4" />}>导出 / 复制</Button>
                            </DropdownTrigger>
                            <DropdownMenu aria-label="CDK导出与复制操作">
                                <DropdownItem key="copy-filtered" startContent={<Copy className="w-4 h-4" />} onPress={() => void handleCopyAllFiltered()}>复制全部筛选结果</DropdownItem>
                                <DropdownItem key="export-page" startContent={<Download className="w-4 h-4" />} onPress={handleExportTxt}>导出当前页 TXT</DropdownItem>
                                <DropdownItem key="export-distribute" startContent={<Download className="w-4 h-4" />} onPress={() => void handleExport('distribute')}>导出分发版</DropdownItem>
                                <DropdownItem key="export-full" startContent={<Download className="w-4 h-4" />} onPress={() => void handleExport('full')}>导出完整版</DropdownItem>
                            </DropdownMenu>
                        </Dropdown>
                    )}
                    {(canUpdate || canDelete) && (
                        <Dropdown>
                            <DropdownTrigger>
                                <Button
                                    variant="flat"
                                    startContent={<MoreVertical className="w-4 h-4" />}
                                    isDisabled={crossPageSelection.size === 0}
                                >
                                    批量操作{crossPageSelection.size > 0 ? `（${crossPageSelection.size}）` : ''}
                                </Button>
                            </DropdownTrigger>
                            <DropdownMenu
                                aria-label="批量操作"
                                disabledKeys={[...(!canUpdate ? ['batch-disable'] : []), ...(!canDelete ? ['batch-delete'] : [])]}
                            >
                                <DropdownItem key="batch-disable" startContent={<Ban className="w-4 h-4" />} onPress={openBatchDisableConfirm}>
                                    停用选中
                                </DropdownItem>
                                <DropdownItem key="batch-delete" color="danger" startContent={<Trash2 className="w-4 h-4" />} onPress={openBatchDeleteConfirm}>
                                    删除选中
                                </DropdownItem>
                            </DropdownMenu>
                        </Dropdown>
                    )}
                    {canCreate && (
                        <Button color="primary" startContent={<Plus className="w-4 h-4" />} onPress={openCreate}>
                            批量生成
                        </Button>
                    )}
                </div>
            </div>

            {/* 列表 */}
            <Card>
                <CardBody className="p-0">
                    <Table
                        aria-label="CDK列表"
                        isHeaderSticky
                        onRowAction={(key) => {
                            const cdk = cdks.find((item) => item.id === Number(key));
                            if (cdk) openDetail(cdk);
                        }}
                        classNames={{
                            wrapper: "max-h-[600px] overflow-x-auto",
                            table: "min-w-[980px]",
                        }}
                    >
                        <TableHeader>
                            <TableColumn width={56} align="center">
                                <div onClick={(event) => event.stopPropagation()}>
                                    <Checkbox
                                        aria-label="选择当前页全部CDK"
                                        isSelected={isCurrentPageSelected}
                                        isIndeterminate={isCurrentPagePartiallySelected}
                                        isDisabled={!canExport}
                                        onValueChange={toggleCurrentPageSelection}
                                    />
                                </div>
                            </TableColumn>
                            <TableColumn>卡密</TableColumn>
                            <TableColumn>套餐</TableColumn>
                            <TableColumn>所属代理</TableColumn>
                            <TableColumn>状态</TableColumn>
                            <TableColumn>有效期</TableColumn>
                            <TableColumn>使用次数</TableColumn>
                            <TableColumn>创建时间</TableColumn>
                            <TableColumn width={80}>操作</TableColumn>
                        </TableHeader>
                        <TableBody
                            isLoading={loading}
                            loadingContent={<Spinner label="加载中..." />}
                            emptyContent="暂无CDK数据"
                        >
                            {cdks.map((cdk) => (
                                <TableRow key={cdk.id} className="cursor-pointer">
                                    <TableCell>
                                        <div onClick={(event) => event.stopPropagation()}>
                                            <Checkbox
                                                aria-label={`选择 CDK ${cdk.cdk}`}
                                                isSelected={crossPageSelection.has(cdk.id)}
                                                isDisabled={!canExport}
                                                onValueChange={(isSelected) => toggleCDKSelection(cdk, isSelected)}
                                            />
                                        </div>
                                    </TableCell>
                                    <TableCell>
                                        <div onClick={(event) => event.stopPropagation()}>
                                            <Snippet hideSymbol size="sm" codeString={cdk.cdk}>{cdk.cdk}</Snippet>
                                        </div>
                                    </TableCell>
                                    <TableCell>
                                        <div className="flex items-center gap-2">
                                            <Package className="w-4 h-4 text-default-400" />
                                            <span className="text-sm">
                                                {cdk.package_name
                                                    || packages.find((p) => p.id === cdk.package_id)?.package_name
                                                    || `套餐ID: ${cdk.package_id}`}
                                            </span>
                                        </div>
                                    </TableCell>
                                    <TableCell>
                                        {cdk.distributor_id ? (
                                            <Chip size="sm" variant="flat" color="primary">
                                                {cdk.distributor_name || `代理#${cdk.distributor_id}`}
                                            </Chip>
                                        ) : (
                                            <Chip size="sm" variant="flat" color="success">自营</Chip>
                                        )}
                                    </TableCell>
                                    <TableCell>{renderStatusChip(cdk)}</TableCell>
                                    <TableCell>
                                        {cdk.expires_at ? (
                                            <div className="text-sm">
                                                <div className={dayjs(cdk.expires_at).isBefore(dayjs()) ? 'text-danger' : 'text-default-600'}>
                                                    {dayjs(cdk.expires_at).format('YYYY-MM-DD HH:mm')}
                                                </div>
                                                {dayjs(cdk.expires_at).isBefore(dayjs()) && (
                                                    <span className="text-xs text-warning">已过期</span>
                                                )}
                                            </div>
                                        ) : (
                                            <span className="text-sm text-default-400">永不过期</span>
                                        )}
                                    </TableCell>
                                    <TableCell>
                                        <span className="text-sm text-default-600">{cdk.use_count || 0} / {cdk.max_uses || 1}</span>
                                    </TableCell>
                                    <TableCell>
                                        <span className="text-sm text-default-600">{dayjs(cdk.created_at).format('YYYY-MM-DD HH:mm')}</span>
                                    </TableCell>
                                    <TableCell>
                                        <div onClick={(event) => event.stopPropagation()}>
                                            {renderRowActions(cdk)}
                                        </div>
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </CardBody>
            </Card>

            {/* 分页 */}
            {totalPages > 0 && (
                <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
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

            {/* 批量生成CDK Modal */}
            <Modal isOpen={isCreateOpen} onClose={onCreateClose} size="xl">
                <ModalContent>
                    <ModalHeader className="flex items-center gap-2">
                        <Gift className="w-5 h-5" />
                        批量生成CDK
                    </ModalHeader>
                    <ModalBody>
                        <div className="space-y-4">
                            {packagesError && <Alert color="warning" title="套餐选项不可用" description={packagesError} endContent={<Button size="sm" variant="flat" onPress={() => void fetchPackages()}>重新加载</Button>} />}
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <Input
                                    label="生成数量"
                                    placeholder="请输入生成数量（1-10000）"
                                    value={createForm.number}
                                    onValueChange={(value) => setCreateForm((current) => ({ ...current, number: digitsOnly(value) }))}
                                    inputMode="numeric"
                                    isRequired
                                />
                                <Input
                                    label="有效期（天）"
                                    placeholder="0 或留空 = 永不过期"
                                    value={createForm.expires_days}
                                    onValueChange={(value) => setCreateForm((current) => ({ ...current, expires_days: digitsOnly(value) }))}
                                    inputMode="numeric"
                                    description="从生成时起算"
                                />
                            </div>
                            <Select
                                label="使用范围"
                                selectedKeys={[createForm.redeem_scope || 'platform']}
                                onSelectionChange={(keys) => setCreateForm((current) => ({ ...current, redeem_scope: String(Array.from(keys)[0] || 'platform') as typeof current.redeem_scope, distributor_id: String(Array.from(keys)[0] || 'platform') === 'distributor' ? current.distributor_id : null }))}
                                variant="bordered"
                            >
                                <SelectItem key="platform">平台自营</SelectItem>
                                <SelectItem key="public_white">通用白牌</SelectItem>
                                <SelectItem key="distributor">分销商官方站</SelectItem>
                            </Select>
                            <Select
                                label="关联套餐"
                                placeholder={packagesLoading ? '正在加载套餐…' : packages.length ? '选择关联套餐' : '暂无可用套餐'}
                                selectedKeys={createForm.package_id ? [String(createForm.package_id)] : []}
                                onSelectionChange={(keys) => {
                                    const key = Array.from(keys)[0];
                                    setCreateForm((current) => ({ ...current, package_id: key ? Number(key) : undefined }));
                                }}
                                isRequired
                                isDisabled={!packages.length}
                                variant="bordered"
                            >
                                {packages.map((pkg) => (
                                    <SelectItem key={String(pkg.id)} textValue={`${pkg.package_name} - ¥${pkg.price}`}>
                                        {pkg.package_name} - ¥{pkg.price}
                                    </SelectItem>
                                ))}
                            </Select>
                            {createForm.redeem_scope === 'distributor' && <Select
                                label="归属分销商"
                                placeholder="选择归属分销商"
                                selectedKeys={createForm.distributor_id ? [String(createForm.distributor_id)] : []}
                                onSelectionChange={(keys) => setCreateForm((current) => ({ ...current, distributor_id: Array.from(keys)[0] ? Number(Array.from(keys)[0]) : null }))}
                                variant="bordered"
                                isRequired
                            >
                                {distributors.map((d) => <SelectItem key={String(d.id)}>{d.username}</SelectItem>)}
                            </Select>}
                            <Textarea
                                label="备注"
                                placeholder="请输入备注信息（可选）"
                                value={createForm.remarks}
                                onValueChange={(remarks) => setCreateForm((current) => ({ ...current, remarks }))}
                                minRows={2}
                                variant="bordered"
                            />
                        </div>
                    </ModalBody>
                    <ModalFooter>
                        <Button variant="light" onPress={onCreateClose}>取消</Button>
                        <Button color="primary" onPress={handleCreate} isDisabled={packagesLoading || !packages.length}>生成</Button>
                    </ModalFooter>
                </ModalContent>
            </Modal>

            {/* 编辑CDK Modal */}
            <Modal isOpen={isEditOpen} onClose={onEditClose} size="xl">
                <ModalContent>
                    <ModalHeader className="flex items-center gap-2">
                        <Edit className="w-5 h-5" />
                        编辑CDK
                    </ModalHeader>
                    <ModalBody>
                        <div className="space-y-4">
                            <Select
                                label="CDK状态"
                                placeholder="选择CDK状态"
                                selectedKeys={formData.status ? [formData.status] : []}
                                onSelectionChange={(keys) => setFormData({ ...formData, status: String(Array.from(keys)[0] || 'unused') as 'used' | 'unused' | 'disabled' })}
                            >
                                <SelectItem key="used">已使用</SelectItem>
                                <SelectItem key="unused">未使用</SelectItem>
                                <SelectItem key="disabled">已停用</SelectItem>
                            </Select>
                            <NumberInput
                                label="延期天数"
                                placeholder="输入正数延长有效期，负数缩短有效期"
                                value={formData.expires_days_extend}
                                onValueChange={(expires_days_extend) => setFormData({ ...formData, expires_days_extend: Number.isNaN(expires_days_extend) ? undefined : expires_days_extend })}
                                step={1}
                                description="留空表示不修改到期时间，正数延长、负数缩短"
                            />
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
                        <Button variant="light" onPress={onEditClose}>取消</Button>
                        <Button color="primary" onPress={handleEdit}>保存</Button>
                    </ModalFooter>
                </ModalContent>
            </Modal>

            {/* CDK详情 Modal */}
            <Modal isOpen={isViewOpen} onClose={onViewClose} size="3xl" scrollBehavior="inside">
                <ModalContent>
                    <ModalHeader className="flex items-center gap-2">
                        <Eye className="w-5 h-5" />
                        CDK详情
                    </ModalHeader>
                    <ModalBody>
                        {selectedCDK && (
                            <div className="space-y-5">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <Snippet hideSymbol size="sm" codeString={selectedCDK.cdk}>{selectedCDK.cdk}</Snippet>
                                    {renderStatusChip(selectedCDK)}
                                </div>

                                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                    <div>
                                        <span className="text-sm text-default-500">CDK ID</span>
                                        <div className="font-medium">{selectedCDK.id}</div>
                                    </div>
                                    <div>
                                        <span className="text-sm text-default-500">关联套餐</span>
                                        <div className="font-medium">
                                            {selectedCDK.package_name
                                                || packages.find((p) => p.id === selectedCDK.package_id)?.package_name
                                                || `套餐ID: ${selectedCDK.package_id}`}
                                        </div>
                                    </div>
                                    <div>
                                        <span className="text-sm text-default-500">所属代理</span>
                                        <div className="font-medium">
                                            {selectedCDK.distributor_id
                                                ? selectedCDK.distributor_name || `代理#${selectedCDK.distributor_id}`
                                                : '自营'}
                                        </div>
                                    </div>
                                    <div>
                                        <span className="text-sm text-default-500">批次</span>
                                        <div className="break-all font-medium">{selectedCDK.batch_id || '-'}</div>
                                    </div>
                                    <div>
                                        <span className="text-sm text-default-500">创建时间</span>
                                        <div className="font-medium">{dayjs(selectedCDK.created_at).format('YYYY-MM-DD HH:mm:ss')}</div>
                                    </div>
                                    <div>
                                        <span className="text-sm text-default-500">有效期</span>
                                        <div className="font-medium">
                                            {selectedCDK.expires_at ? (
                                                <>
                                                    {dayjs(selectedCDK.expires_at).format('YYYY-MM-DD HH:mm:ss')}
                                                    {dayjs(selectedCDK.expires_at).isBefore(dayjs()) && (
                                                        <span className="ml-2 text-xs text-danger">(已过期)</span>
                                                    )}
                                                </>
                                            ) : (
                                                <span className="text-default-400">永不过期</span>
                                            )}
                                        </div>
                                    </div>
                                    <div>
                                        <span className="text-sm text-default-500">使用次数</span>
                                        <div className="font-medium">{selectedCDK.use_count || 0} / {selectedCDK.max_uses || 1}</div>
                                    </div>
                                    <div>
                                        <span className="text-sm text-default-500">最近兑换来源</span>
                                        <div className="break-all font-medium">{selectedCDK.latest_source_domain || '历史记录 / 未知来源'}</div>
                                    </div>
                                    {selectedCDK.used_at && (
                                        <div>
                                            <span className="text-sm text-default-500">最近使用时间</span>
                                            <div className="font-medium">{dayjs(selectedCDK.used_at).format('YYYY-MM-DD HH:mm:ss')}</div>
                                        </div>
                                    )}
                                    {selectedCDK.user_id && (
                                        <div>
                                            <span className="text-sm text-default-500">使用用户</span>
                                            <div className="font-medium">
                                                {selectedCDK.user_username || selectedCDK.user_email || `ID: ${selectedCDK.user_id}`}
                                                {selectedCDK.user_username && selectedCDK.user_email && (
                                                    <span className="ml-2 text-sm text-default-500">({selectedCDK.user_email})</span>
                                                )}
                                            </div>
                                        </div>
                                    )}
                                </div>

                                {selectedCDK.remarks && (
                                    <Alert isVisible color="default" variant="flat" title="备注" description={selectedCDK.remarks} />
                                )}

                                <Divider />

                                <div className="space-y-2">
                                    <div className="flex items-center justify-between">
                                        <span className="font-medium">兑换记录</span>
                                        <span className="text-sm text-default-500">
                                            累计 {selectedCDK.redemption_count || usageLogs.length} 次
                                        </span>
                                    </div>
                                    {usageLoading ? (
                                        <div className="flex justify-center py-4"><Spinner size="sm" label="加载兑换记录..." /></div>
                                    ) : usageLogs.length === 0 ? (
                                        <p className="py-2 text-sm text-default-400">暂无兑换记录</p>
                                    ) : (
                                        <Table aria-label="兑换记录" removeWrapper>
                                            <TableHeader>
                                                <TableColumn>兑换时间</TableColumn>
                                                <TableColumn>用户</TableColumn>
                                                <TableColumn>来源域名</TableColumn>
                                                <TableColumn>IP</TableColumn>
                                            </TableHeader>
                                            <TableBody>
                                                {usageLogs.map((log, index) => (
                                                    <TableRow key={log.id ?? index}>
                                                        <TableCell className="text-sm">
                                                            {log.created_at ? dayjs(log.created_at).format('YYYY-MM-DD HH:mm:ss') : '-'}
                                                        </TableCell>
                                                        <TableCell className="text-sm">
                                                            {log.user_email_masked || (log.user_id ? `用户#${log.user_id}` : '-')}
                                                        </TableCell>
                                                        <TableCell className="text-sm">{log.source_domain || '-'}</TableCell>
                                                        <TableCell className="text-sm">{log.ip_address || '-'}</TableCell>
                                                    </TableRow>
                                                ))}
                                            </TableBody>
                                        </Table>
                                    )}
                                </div>
                            </div>
                        )}
                    </ModalBody>
                    <ModalFooter>
                        {canUpdate && selectedCDK && (
                            <Button
                                variant="flat"
                                color={selectedCDK.status === 'disabled' ? 'success' : 'warning'}
                                startContent={selectedCDK.status === 'disabled' ? <CheckCircle className="w-4 h-4" /> : <Ban className="w-4 h-4" />}
                                onPress={() => void setCDKStatus(selectedCDK, selectedCDK.status === 'disabled' ? 'unused' : 'disabled')}
                            >
                                {selectedCDK.status === 'disabled' ? '启用' : '停用'}
                            </Button>
                        )}
                        {canUpdate && selectedCDK && (
                            <Button
                                variant="flat"
                                startContent={<Edit className="w-4 h-4" />}
                                onPress={() => {
                                    const cdk = selectedCDK;
                                    onViewClose();
                                    openEditModal(cdk);
                                }}
                            >
                                编辑
                            </Button>
                        )}
                        {canDelete && selectedCDK && (
                            <Button
                                color="danger"
                                variant="flat"
                                startContent={<Trash2 className="w-4 h-4" />}
                                onPress={() => {
                                    const cdk = selectedCDK;
                                    onViewClose();
                                    openDeleteConfirm(cdk);
                                }}
                            >
                                删除
                            </Button>
                        )}
                        <Button color="primary" onPress={onViewClose}>关闭</Button>
                    </ModalFooter>
                </ModalContent>
            </Modal>

            {/* 二次确认 Modal */}
            <Modal isOpen={confirmState !== null} onClose={() => setConfirmState(null)} size="md">
                <ModalContent>
                    <ModalHeader className={confirmState?.color === 'danger' ? 'flex items-center gap-2 text-danger' : 'flex items-center gap-2'}>
                        {confirmState?.title}
                    </ModalHeader>
                    <ModalBody>
                        <div className="text-sm text-default-700">{confirmState?.description}</div>
                    </ModalBody>
                    <ModalFooter>
                        <Button variant="light" onPress={() => setConfirmState(null)}>取消</Button>
                        <Button color={confirmState?.color || 'primary'} onPress={runConfirm} isLoading={confirmLoading}>
                            {confirmState?.confirmLabel || '确认'}
                        </Button>
                    </ModalFooter>
                </ModalContent>
            </Modal>
        </div>
    );
};

export default CDKManagePage;
