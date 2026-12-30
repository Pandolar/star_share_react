import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import '../../admin/styles/admin.css';
import { VeynodeSpinner } from '../../admin/ui';
import { ChatwootWidget, toggleChatwoot } from '../../components/chat/ChatwootWidget';
import { useCustomerService } from '../../contexts/CustomerServiceContext';

const CustomerServicePage: React.FC = () => {
  const { provider, loading } = useCustomerService();
  const navigate = useNavigate();

  useEffect(() => {
    if (loading) return;

    if (provider === 'chatwoot') {
      const timer = setTimeout(() => {
        toggleChatwoot('open');
      }, 1000);
      return () => clearTimeout(timer);
    }

    navigate('/user-center?tab=support', { replace: true });
  }, [provider, loading, navigate]);

  if (loading) {
    return (
      <div className="admin-v2 flex min-h-screen items-center justify-center bg-[var(--a-canvas)]">
        <VeynodeSpinner className="size-8 text-[var(--a-primary)]" />
      </div>
    );
  }

  if (provider === 'chatwoot') {
    return <ChatwootWidget mode="auto" hideMessageBubble={false} />;
  }

  return null;
};

export default CustomerServicePage;
