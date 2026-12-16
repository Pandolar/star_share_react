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
    NumberInput,
    useDisclosure,
    Card,
    CardBody,
    CardHeader,
    Textarea,
    Select,
    SelectItem,
    Spinner,
    Switch,
} from '@heroui/react';
import {
    Search,
    Plus,
    MoreVertical,
    Edit,
    Trash2,
    Eye,
    Package,
    Filter,
    RefreshCw,
    Gift,
    DollarSign,
    Clock,
    Star,
} from 'lucide-react';
import dayjs from 'dayjs';
import adminApiService from '../../services/adminApi';
import { Package as PackageType, CreatePackageRequest, UpdatePackageRequest, PackageQueryParams } from '../../types/admin';
import { showToast } from '../../components/Toast';
import { PriceImpactSummary } from '../../utils/confirmPriceImpact';
import type { ImpactPreview } from '../../types/site';
import { useAdminAuth } from '../../contexts/AdminAuthContext';

/**
 * 套餐管理页面
 * 提供套餐的增删改查功能
 */
const PackagesManagePage: React.FC = () => {
    const { can } = useAdminAuth();
    const canCreate = can('package.create');
    const canUpdate = can('package.update');
    const canDelete = can('package.delete');
    // 状态管理
    const [packages, setPackages] = useState<PackageType[]>([]);
    const [loading, setLoading] = useState(false);
    const [searchInput, setSearchInput] = useState('');
    const [searchQuery, setSearchQuery] = useState('');
    const [categoryFilter, setCategoryFilter] = useState<string>('all');
    const [statusFilter, setStatusFilter] = useState<string>('1');
    const [currentPage, setCurrentPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const [total, setTotal] = useState(0);
    const [selectedPackage, setSelectedPackage] = useState<PackageType | null>(null);
    const [formData, setFormData] = useState<Partial<CreatePackageRequest | UpdatePackageRequest>>({});
    const [statusUpdatingId, setStatusUpdatingId] = useState<number | null>(null);

    // Modal控制
    const { isOpen: isCreateOpen, onOpen: onCreateOpen, onClose: onCreateClose } = useDisclosure();
    const { isOpen: isEditOpen, onOpen: onEditOpen, onClose: onEditClose } = useDisclosure();
    const [review, setReview] = useState<ImpactPreview>();
    const [editing, setEditing] = useState(false);
    const { isOpen: isViewOpen, onOpen: onViewOpen, onClose: onViewClose } = useDisclosure();
    const { isOpen: isDeleteOpen, onOpen: onDeleteOpen, onClose: onDeleteClose } = useDisclosure();

    const [pageSize, setPageSize] = useState<number>(10);

    // 套餐类型选项
    const categoryOptions = [
        { key: 'all', label: '全部类型' },
        { key: 'GPT', label: 'GPT' },
        { key: '克劳德', label: '克劳德' },
        { key: 'Claude', label: 'Claude' },
        { key: 'reset', label: '配额重置' },
        { key: '其他', label: '其他' },
    ];

    // 套餐等级选项
    const levelOptions = [
        { key: '基础', label: '基础' },
        { key: '黄金', label: '黄金' },
        { key: '钻石', label: '钻石' },
        { key: '终极', label: '终极' },
        { key: 'Supreme', label: 'Supreme' },
        { key: 'VIP', label: 'VIP' },
    ];

    // 获取套餐列表
    const fetchPackages = useCallback(async () => {
        setLoading(true);
        try {
            const params: PackageQueryParams = {
                current_page: currentPage,
                page_size: pageSize,
            };

            if (searchQuery.trim()) {
                params.querystring = searchQuery.trim();
            }

            if (categoryFilter !== 'all') {
                params.category = categoryFilter;
            }
            if (statusFilter !== 'all') {
                params.status = Number(statusFilter) as 0 | 1;
            }

            const response = await adminApiService.getPackages(params);

            if (response.code === 20000) {
                setPackages(Array.isArray(response.data) ? response.data : []);
                const totalNum = Number(response.total) || 0;
                const nextTotalPages = Math.max(1, Math.ceil(totalNum / pageSize));
                setTotal(totalNum);
                setTotalPages(nextTotalPages);
                if (currentPage > nextTotalPages) setCurrentPage(nextTotalPages);
            } else {
                // 错误捕获：显示空表格
                setPackages([]);
                setTotal(0);
                setTotalPages(1);
                showToast(response.msg || '获取套餐列表失败', 'error');
            }
        } catch {
            // 错误捕获：显示空表格
            setPackages([]);
            setTotal(0);
            setTotalPages(1);
            showToast('获取套餐列表失败', 'error');
        } finally {
            setLoading(false);
        }
    }, [currentPage, searchQuery, categoryFilter, statusFilter, pageSize]);

    // 初始化和依赖更新
    useEffect(() => {
        fetchPackages();
    }, [fetchPackages]);

    // 处理搜索
    const handleSearch = () => {
        const nextQuery = searchInput.trim();
        if (currentPage === 1 && searchQuery === nextQuery) {
            fetchPackages();
            return;
        }
        setCurrentPage(1);
        setSearchQuery(nextQuery);
    };

    // 处理重置
    const handleReset = () => {
        setSearchInput('');
        setSearchQuery('');
        setCategoryFilter('all');
        setStatusFilter('1');
        setCurrentPage(1);
    };

    const openCreateModal = () => {
        setFormData({ status: 1 });
        onCreateOpen();
    };

    // 处理创建套餐
    const handleCreate = async () => {
        try {
            const createData = formData as CreatePackageRequest;
            if (!createData.package_name || !createData.category || !createData.price || !createData.duration || !createData.level || !createData.priority) {
                showToast('套餐名称、类型、价格、时长、等级和优先级不能为空', 'warning');
                return;
            }
            if (createData.price <= 0 || !Number.isInteger(createData.duration) || createData.duration <= 0 || !Number.isInteger(createData.priority) || createData.priority <= 0) {
                showToast('价格必须大于 0，时长和优先级必须是正整数', 'warning');
                return;
            }

            const response = await adminApiService.createPackage(createData);
            if (response.code === 20000) {
                showToast('创建套餐成功', 'success');
                onCreateClose();
                fetchPackages();
                setFormData({});
            } else {
                showToast(response.msg || '创建套餐失败', 'error');
            }
        } catch {
            showToast('创建套餐失败', 'error');
        }
    };

    const handleEdit = async () => {
        if (!selectedPackage || editing) return;
        setEditing(true);
        try {
            const updateData = {
                id: selectedPackage.id,
                ...formData
            } as UpdatePackageRequest;
            let impactToken = review?.impact_token;
            if (!review && updateData.price !== undefined && Number(updateData.price) !== Number(selectedPackage.price)) {
                const preview = await adminApiService.updatePackage({ ...updateData, preview_only: true });
                const previewData = preview.data;
                if (preview.code !== 20000 || !previewData?.impact_token || !Array.isArray(previewData.impacts)) {
                    showToast(preview.msg || '未获取到调价预览，请刷新后重试', 'error');
                    return;
                }
                if (previewData.impacts.length) { setReview(previewData); return; }
                impactToken = previewData.impact_token;
            }
            const response = await adminApiService.updatePackage({ ...updateData, ...(impactToken ? { impact_token: impactToken } : {}) });
            if (response.code === 20000) {
                showToast('更新套餐成功', 'success');
                onEditClose();
                fetchPackages();
                setFormData({});
                setSelectedPackage(null);
            } else {
                setReview(undefined);
                showToast(response.msg || '更新套餐失败', 'error');
            }
        } catch {
            showToast('更新套餐失败', 'error');
        } finally { setEditing(false); }
    };

    const handleStatusChange = async (pkg: PackageType, status: 0 | 1) => {
        if (pkg.status === status || statusUpdatingId !== null) return;
        setStatusUpdatingId(pkg.id);
        try {
            const response = await adminApiService.updatePackage({ id: pkg.id, status });
            if (response.code !== 20000) {
                showToast(response.msg || `${status === 1 ? '上架' : '下架'}套餐失败`, 'error');
                return;
            }
            showToast(`套餐已${status === 1 ? '上架' : '下架'}`, 'success');
            await fetchPackages();
        } catch {
            showToast(`${status === 1 ? '上架' : '下架'}套餐失败`, 'error');
        } finally {
            setStatusUpdatingId(null);
        }
    };

    // 处理删除套餐
    const handleDelete = async () => {
        try {
            if (!selectedPackage) return;

            const response = await adminApiService.deletePackage(selectedPackage.id);
            if (response.code === 20000) {
                showToast('删除套餐成功', 'success');
                onDeleteClose();
                fetchPackages();
                setSelectedPackage(null);
            } else {
                showToast(response.msg || '删除套餐失败', 'error');
            }
        } catch {
            showToast('删除套餐失败', 'error');
        }
    };

    // 打开编辑Modal
    const openEditModal = (pkg: PackageType) => {
        setSelectedPackage(pkg);
        setFormData({
            package_name: pkg.package_name,
            category: pkg.category,
            price: Number(pkg.price),
            duration: pkg.duration,
            level: pkg.level,
            priority: pkg.priority,
            introduce: pkg.introduce || '',
            remarks: pkg.remarks || '',
            status: pkg.status,
        });
        setReview(undefined);
        onEditOpen();
    };

    // 打开查看Modal
    const openViewModal = (pkg: PackageType) => {
        setSelectedPackage(pkg);
        onViewOpen();
    };

    // 打开删除Modal
    const openDeleteModal = (pkg: PackageType) => {
        setSelectedPackage(pkg);
        onDeleteOpen();
    };

    // 状态渲染
    const renderStatus = (status: number) => (
        <Chip
            color={status === 1 ? 'success' : 'danger'}
            variant="flat"
            size="sm"
        >
            {status === 1 ? '上架' : '下架'}
        </Chip>
    );

    // 等级渲染
    const renderLevel = (level: string) => {
        const colorMap: Record<string, 'default' | 'primary' | 'secondary' | 'success' | 'warning' | 'danger'> = {
            '基础': 'default',
            '黄金': 'warning',
            '钻石': 'primary',
            '终极': 'danger',
            'Supreme': 'secondary',
            'VIP': 'secondary',
        };

        return (
            <Chip
                color={colorMap[level] || 'default'}
                variant="flat"
                size="sm"
                startContent={<Star className="w-3 h-3" />}
            >
                {level}
            </Chip>
        );
    };

    // 操作按钮渲染
    const renderActions = (pkg: PackageType) => (
        <Dropdown>
            <DropdownTrigger>
                <Button
                    isIconOnly
                    variant="light"
                    size="sm"
                >
                    <MoreVertical className="w-4 h-4" />
                </Button>
            </DropdownTrigger>
            <DropdownMenu aria-label="套餐操作" disabledKeys={[...(!canUpdate ? ['edit'] : []), ...(!canDelete ? ['delete'] : [])]}>
                <DropdownItem
                    key="view"
                    startContent={<Eye className="w-4 h-4" />}
                    onPress={() => openViewModal(pkg)}
                >
                    查看详情
                </DropdownItem>
                <DropdownItem
                    key="edit"
                    startContent={<Edit className="w-4 h-4" />}
                    onPress={() => openEditModal(pkg)}
                >
                    编辑
                </DropdownItem>
                <DropdownItem
                    key="delete"
                    color="danger"
                    startContent={<Trash2 className="w-4 h-4" />}
                    onPress={() => openDeleteModal(pkg)}
                >
                    删除
                </DropdownItem>
            </DropdownMenu>
        </Dropdown>
    );

    return (
        <div className="space-y-6">
            {/* 页面标题 */}
            <div className="flex items-center gap-3">
                <Package className="w-6 h-6 text-primary" />
                <h1 className="text-2xl font-bold text-default-800">套餐管理</h1>
            </div>

            {/* 搜索和筛选区域 */}
            <Card>
                <CardHeader>
                    <div className="flex items-center gap-2">
                        <Filter className="w-4 h-4" />
                        <span className="font-medium">筛选条件</span>
                    </div>
                </CardHeader>
                <CardBody>
                    <div className="flex flex-col sm:flex-row gap-4">
                        <Input
                            placeholder="搜索套餐名称..."
                            value={searchInput}
                            onValueChange={setSearchInput}
                            startContent={<Search className="w-4 h-4 text-default-400" />}
                            className="flex-1"
                            onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                        />
                        <Select
                            placeholder="选择类型"
                            selectedKeys={[categoryFilter]}
                            onSelectionChange={(keys) => {
                                setCategoryFilter(String(Array.from(keys)[0] || 'all'));
                                setCurrentPage(1);
                            }}
                            className="w-full sm:w-40"
                        >
                            {categoryOptions.map((option) => (
                                <SelectItem key={option.key}>
                                    {option.label}
                                </SelectItem>
                            ))}
                        </Select>
                        <Select
                            aria-label="套餐状态"
                            selectedKeys={[statusFilter]}
                            onSelectionChange={(keys) => {
                                setStatusFilter(String(Array.from(keys)[0] || '1'));
                                setCurrentPage(1);
                            }}
                            className="w-full sm:w-36"
                        >
                            <SelectItem key="1">已上架</SelectItem>
                            <SelectItem key="0">已下架</SelectItem>
                            <SelectItem key="all">全部状态</SelectItem>
                        </Select>
                        <div className="flex gap-2">
                            <Button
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
            <div className="flex justify-between items-center">
                <div className="text-sm text-default-600">
                    共 {total} 个套餐
                </div>
                {canCreate && <Button
                    color="primary"
                    startContent={<Plus className="w-4 h-4" />}
                    onPress={openCreateModal}
                >
                    添加套餐
                </Button>}
            </div>

            {/* 套餐表格 */}
            <Card>
                <CardBody className="p-0">
                    <Table
                        aria-label="套餐列表"
                        isHeaderSticky
                        classNames={{
                            wrapper: "max-h-[600px] overflow-x-auto",
                            table: "min-w-[1100px]",
                        }}
                    >
                        <TableHeader>
                            <TableColumn width={100}>ID</TableColumn>
                            <TableColumn>套餐信息</TableColumn>
                            <TableColumn>价格</TableColumn>
                            <TableColumn>时长</TableColumn>
                            <TableColumn>等级</TableColumn>
                            <TableColumn>优先级</TableColumn>
                            <TableColumn>状态</TableColumn>
                            <TableColumn>备注</TableColumn>
                            <TableColumn width={80}>操作</TableColumn>
                        </TableHeader>
                        <TableBody
                            isLoading={loading}
                            loadingContent={<Spinner label="加载中..." />}
                            emptyContent="暂无套餐数据"
                        >
                            {packages.map((pkg) => (
                                <TableRow key={pkg.id} onDoubleClick={() => { if (canUpdate) openEditModal(pkg); }}>
                                    <TableCell>{pkg.id}</TableCell>
                                    <TableCell>
                                        <div className="space-y-1">
                                            <div className="font-medium">{pkg.package_name}</div>
                                            <div className="text-sm text-default-500">{pkg.category}</div>
                                        </div>
                                    </TableCell>
                                    <TableCell>
                                        <div className="flex items-center gap-1 text-sm font-medium text-success">
                                            <DollarSign className="w-3 h-3" />
                                            ¥{pkg.price}
                                        </div>
                                    </TableCell>
                                    <TableCell>
                                        <div className="flex items-center gap-1 text-xs text-default-500">
                                            <Clock className="w-3 h-3" />
                                            {pkg.duration}天
                                        </div>
                                    </TableCell>
                                    <TableCell>{renderLevel(pkg.level)}</TableCell>
                                    <TableCell>
                                        <Chip variant="flat" size="sm">
                                            {pkg.priority}
                                        </Chip>
                                    </TableCell>
                                    <TableCell>
                                        <Switch
                                            size="sm"
                                            color="success"
                                            isSelected={pkg.status === 1}
                                            isDisabled={!canUpdate || statusUpdatingId !== null}
                                            onValueChange={(selected) => void handleStatusChange(pkg, selected ? 1 : 0)}
                                            aria-label={`${pkg.package_name}${pkg.status === 1 ? '下架' : '上架'}`}
                                        >
                                            <span className={pkg.status === 1 ? 'text-success-700' : 'text-default-500'}>
                                                {statusUpdatingId === pkg.id ? '更新中' : pkg.status === 1 ? '已上架' : '已下架'}
                                            </span>
                                        </Switch>
                                    </TableCell>
                                    <TableCell>
                                        <div className="max-w-40 truncate text-sm text-default-600">
                                            {pkg.remarks || '-'}
                                        </div>
                                    </TableCell>
                                    <TableCell>{renderActions(pkg)}</TableCell>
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

            {/* 创建套餐Modal */}
            <Modal
                isOpen={isCreateOpen}
                onClose={onCreateClose}
                size="3xl"
                scrollBehavior="inside"
            >
                <ModalContent>
                    <ModalHeader className="flex gap-2 items-center">
                        <Gift className="w-5 h-5" />
                        添加套餐
                    </ModalHeader>
                    <ModalBody>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <Input
                                label="套餐名称"
                                placeholder="请输入套餐名称"
                                value={formData.package_name || ''}
                                onValueChange={(package_name) => setFormData({ ...formData, package_name })}
                                isRequired
                            />
                            <Select
                                label="套餐类型"
                                placeholder="选择套餐类型"
                                selectedKeys={formData.category ? [formData.category] : []}
                                onSelectionChange={(keys) => setFormData({ ...formData, category: String(Array.from(keys)[0] || '') })}
                                isRequired
                            >
                                {categoryOptions.map((option) => (
                                    <SelectItem key={option.key}>
                                        {option.label}
                                    </SelectItem>
                                ))}
                            </Select>
                            <NumberInput
                                label="套餐价格"
                                placeholder="请输入价格（元）"
                                value={formData.price}
                                onValueChange={(price) => setFormData({ ...formData, price: Number.isNaN(price) ? undefined : price })}
                                startContent={<DollarSign className="w-4 h-4" />}
                                minValue={0.01}
                                step={0.01}
                                isRequired
                            />
                            <NumberInput
                                label="套餐时长"
                                placeholder="请输入时长（天）"
                                value={formData.duration}
                                onValueChange={(duration) => setFormData({ ...formData, duration: Number.isNaN(duration) ? undefined : duration })}
                                startContent={<Clock className="w-4 h-4" />}
                                minValue={1}
                                step={1}
                                isRequired
                            />
                            <Select
                                label="套餐等级"
                                placeholder="选择套餐等级"
                                selectedKeys={formData.level ? [formData.level] : []}
                                onSelectionChange={(keys) => setFormData({ ...formData, level: String(Array.from(keys)[0] || '') })}
                                isRequired
                            >
                                {levelOptions.map((option) => (
                                    <SelectItem key={option.key}>
                                        {option.label}
                                    </SelectItem>
                                ))}
                            </Select>
                            <NumberInput
                                label="优先级"
                                placeholder="请输入优先级（数字越大越靠前）"
                                value={formData.priority}
                                onValueChange={(priority) => setFormData({ ...formData, priority: Number.isNaN(priority) ? undefined : priority })}
                                minValue={1}
                                step={1}
                                isRequired
                            />
                            <Select
                                label="状态"
                                placeholder="选择状态"
                                selectedKeys={formData.status !== undefined ? [String(formData.status)] : []}
                                onSelectionChange={(keys) => setFormData({ ...formData, status: Number(Array.from(keys)[0] || 1) as 0 | 1 })}
                            >
                                <SelectItem key="1">上架</SelectItem>
                                <SelectItem key="0">下架</SelectItem>
                            </Select>
                        </div>
                        <Textarea
                            label="套餐介绍"
                            placeholder="请输入套餐介绍（可选）"
                            value={formData.introduce || ''}
                            onValueChange={(introduce) => setFormData({ ...formData, introduce })}
                            minRows={3}
                            className="mt-4"
                        />
                        <Textarea
                            label="备注"
                            placeholder="请输入备注信息（可选）"
                            value={formData.remarks || ''}
                            onValueChange={(remarks) => setFormData({ ...formData, remarks })}
                            minRows={2}
                        />
                    </ModalBody>
                    <ModalFooter>
                        <Button variant="light" onPress={onCreateClose}>
                            取消
                        </Button>
                        <Button color="primary" onPress={handleCreate}>
                            创建
                        </Button>
                    </ModalFooter>
                </ModalContent>
            </Modal>

            {/* 编辑套餐Modal */}
            <Modal
                isOpen={isEditOpen}
                onClose={() => { if (!editing) onEditClose(); }} isDismissable={!editing}
                size="3xl"
                scrollBehavior="inside"
            >
                <ModalContent>
                    <ModalHeader className="flex gap-2 items-center">
                        <Edit className="w-5 h-5" />
                        {review ? '确认售价与收益变更' : '编辑套餐'}
                    </ModalHeader>
                    <ModalBody>
                        {review ? <><p>{selectedPackage?.package_name} · 参考价 ¥{selectedPackage?.price} → ¥{formData.price}</p><PriceImpactSummary {...review} /></> : <>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <Input
                                label="套餐名称"
                                placeholder="请输入套餐名称"
                                value={formData.package_name || ''}
                                onValueChange={(package_name) => setFormData({ ...formData, package_name })}
                            />
                            <Select
                                label="套餐类型"
                                placeholder="选择套餐类型"
                                selectedKeys={formData.category ? [formData.category] : []}
                                onSelectionChange={(keys) => setFormData({ ...formData, category: String(Array.from(keys)[0] || '') })}
                            >
                                {categoryOptions.map((option) => (
                                    <SelectItem key={option.key}>
                                        {option.label}
                                    </SelectItem>
                                ))}
                            </Select>
                            <NumberInput
                                label="套餐价格"
                                placeholder="请输入价格（元）"
                                value={formData.price}
                                onValueChange={(price) => setFormData({ ...formData, price: Number.isNaN(price) ? undefined : price })}
                                startContent={<DollarSign className="w-4 h-4" />}
                                minValue={0}
                                step={0.01}
                            />
                            <NumberInput
                                label="套餐时长"
                                placeholder="请输入时长（天）"
                                value={formData.duration}
                                onValueChange={(duration) => setFormData({ ...formData, duration: Number.isNaN(duration) ? undefined : duration })}
                                startContent={<Clock className="w-4 h-4" />}
                                minValue={1}
                                step={1}
                            />
                            <Select
                                label="套餐等级"
                                placeholder="选择套餐等级"
                                selectedKeys={formData.level ? [formData.level] : []}
                                onSelectionChange={(keys) => setFormData({ ...formData, level: String(Array.from(keys)[0] || '') })}
                            >
                                {levelOptions.map((option) => (
                                    <SelectItem key={option.key}>
                                        {option.label}
                                    </SelectItem>
                                ))}
                            </Select>
                            <NumberInput
                                label="优先级"
                                placeholder="请输入优先级"
                                value={formData.priority}
                                onValueChange={(priority) => setFormData({ ...formData, priority: Number.isNaN(priority) ? undefined : priority })}
                                minValue={0}
                                step={1}
                            />
                            <Select
                                label="上架状态"
                                description="下架后用户端不可购买或兑换该套餐，历史订单和套餐记录不受影响。"
                                selectedKeys={formData.status !== undefined ? [String(formData.status)] : []}
                                onSelectionChange={(keys) => setFormData({ ...formData, status: Number(Array.from(keys)[0] || 0) as 0 | 1 })}
                            >
                                <SelectItem key="1">上架</SelectItem>
                                <SelectItem key="0">下架</SelectItem>
                            </Select>
                        </div>
                        <Textarea
                            label="套餐介绍"
                            placeholder="请输入套餐介绍"
                            value={formData.introduce || ''}
                            onValueChange={(introduce) => setFormData({ ...formData, introduce })}
                            minRows={3}
                            className="mt-4"
                        />
                        <Textarea
                            label="备注"
                            placeholder="请输入备注信息"
                            value={formData.remarks || ''}
                            onValueChange={(remarks) => setFormData({ ...formData, remarks })}
                            minRows={2}
                        />
                        </>}
                    </ModalBody>
                    <ModalFooter>
                        <Button variant="light" isDisabled={editing} onPress={() => review ? setReview(undefined) : onEditClose()}>
                            {review ? '返回修改' : '取消'}
                        </Button>
                        <Button color="primary" isLoading={editing} onPress={handleEdit}>
                            {review ? '确认修改并同步' : '保存'}
                        </Button>
                    </ModalFooter>
                </ModalContent>
            </Modal>

            {/* 查看套餐详情Modal */}
            <Modal
                isOpen={isViewOpen}
                onClose={onViewClose}
                size="2xl"
            >
                <ModalContent>
                    <ModalHeader className="flex gap-2 items-center">
                        <Eye className="w-5 h-5" />
                        套餐详情
                    </ModalHeader>
                    <ModalBody>
                        {selectedPackage && (
                            <div className="space-y-4">
                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <span className="text-sm text-default-500">套餐ID</span>
                                        <div className="font-medium">{selectedPackage.id}</div>
                                    </div>
                                    <div>
                                        <span className="text-sm text-default-500">套餐名称</span>
                                        <div className="font-medium">{selectedPackage.package_name}</div>
                                    </div>
                                    <div>
                                        <span className="text-sm text-default-500">套餐类型</span>
                                        <div className="font-medium">{selectedPackage.category}</div>
                                    </div>
                                    <div>
                                        <span className="text-sm text-default-500">价格</span>
                                        <div className="font-medium text-success">¥{selectedPackage.price}</div>
                                    </div>
                                    <div>
                                        <span className="text-sm text-default-500">时长</span>
                                        <div className="font-medium">{selectedPackage.duration}天</div>
                                    </div>
                                    <div>
                                        <span className="text-sm text-default-500">等级</span>
                                        <div>{renderLevel(selectedPackage.level)}</div>
                                    </div>
                                    <div>
                                        <span className="text-sm text-default-500">优先级</span>
                                        <div className="font-medium">{selectedPackage.priority}</div>
                                    </div>
                                    <div>
                                        <span className="text-sm text-default-500">状态</span>
                                        <div>{renderStatus(selectedPackage.status)}</div>
                                    </div>
                                    {selectedPackage.created_at && (
                                        <div>
                                            <span className="text-sm text-default-500">创建时间</span>
                                            <div className="font-medium">
                                                {dayjs(selectedPackage.created_at).format('YYYY-MM-DD HH:mm:ss')}
                                            </div>
                                        </div>
                                    )}
                                    {selectedPackage.updated_at && (
                                        <div>
                                            <span className="text-sm text-default-500">更新时间</span>
                                            <div className="font-medium">
                                                {dayjs(selectedPackage.updated_at).format('YYYY-MM-DD HH:mm:ss')}
                                            </div>
                                        </div>
                                    )}
                                </div>
                                {selectedPackage.introduce && (
                                    <Alert isVisible color="primary" variant="flat" title="套餐介绍" description={selectedPackage.introduce} />
                                )}
                                {selectedPackage.remarks && (
                                    <Alert isVisible color="default" variant="flat" title="备注" description={selectedPackage.remarks} />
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
                            确定要删除套餐 <strong>{selectedPackage?.package_name}</strong> 吗？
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

export default PackagesManagePage; 
