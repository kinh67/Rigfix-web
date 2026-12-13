import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { apiConfigured, apiRequest, getApiSetupMessage, getSavedLoginEmail, setSavedLoginEmail } from './lib/api.js';
import { useAuth } from './context/AuthContext.jsx';
import { useToast } from './components/ToastProvider.jsx';
import { ActionButton, AuthShell, EmptyState, LoadingScreen, PageHeading, ServiceCard, StatusPipeline } from './components/Ui.jsx';

const categories = ['All', 'Phones', 'Computers', 'Networking', 'Other'];
const stageNames = ['Request received', 'Diagnosing', 'In repair', 'Ready for pickup', 'Completed'];
const repairAdvanceLabels = [
  'Advance to Diagnosing',
  'Advance to In repair',
  'Mark ready for pickup & notify customer',
  'Mark Completed & notify customer'
];
const repairStatusFilters = [
  { label: 'All', status: null },
  { label: 'Request received', status: 0 },
  { label: 'Diagnosing', status: 1 },
  { label: 'In repair', status: 2 },
  { label: 'Ready for pickup', status: 3 },
  { label: 'Completed', status: 4 }
];

function formatStageAge(timestamp) {
  const updatedAt = new Date(timestamp || '').getTime();
  if (!Number.isFinite(updatedAt)) return 'Time unavailable';
  const hours = Math.max(0, Math.floor((Date.now() - updatedAt) / 3600000));
  if (hours < 1) return 'Less than 1 hour';
  if (hours < 24) return `${hours} ${hours === 1 ? 'hour' : 'hours'}`;
  const days = Math.floor(hours / 24);
  return `${days} ${days === 1 ? 'day' : 'days'}`;
}

function ProtectedRoute({ children, adminOnly = false }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <LoadingScreen />;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  if (adminOnly && user.role !== 'admin') return <Navigate to="/" replace />;
  return children;
}

function AppLayout({ children }) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const location = useLocation();
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    let active = true;
    let failureReported = false;
    if (!user) {
      setUnreadCount(0);
      return () => { active = false; };
    }
    const fetchUnread = () => apiRequest('notifications')
      .then(({ notifications }) => {
        if (active) {
          failureReported = false;
          setUnreadCount(notifications.filter(item => !item.is_read).length);
        }
      })
      .catch(error => {
        if (!active || error.status === 401 || failureReported) return;
        failureReported = true;
        showToast(error.message, 'error');
      });
    fetchUnread();
    const timer = window.setInterval(fetchUnread, 30000);
    return () => { active = false; window.clearInterval(timer); };
  }, [user, location.pathname, showToast]);

  const navItems = user?.role === 'admin'
    ? [{ to: '/', label: 'Dashboard', icon: '⌂' }, { to: '/repairs', label: 'Repairs', icon: '⌁' }, { to: '/customers', label: 'Customers', icon: '♧' }, { to: '/updates', label: 'Updates', icon: '◌' }, { to: '/profile', label: 'Profile', icon: '◎' }]
    : [{ to: '/', label: 'Home', icon: '⌂' }, ...(user ? [{ to: '/repairs', label: 'Repairs', icon: '⌁' }, { to: '/updates', label: 'Updates', icon: '◌' }, { to: '/profile', label: 'Profile', icon: '◎' }] : [])];

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <Link to="/" className="brand"><span className="brand-mark">R</span><span>Rigi<span className="brand-light">Fix</span></span></Link>
          <div className="topbar-right">
            <span className="topbar-note">Repairs, made easy.</span>
            {user ? (
              <Link to="/updates" className={`notification-button ${location.pathname === '/updates' ? 'active' : ''}`} aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}>
                <span aria-hidden="true">♧</span>{unreadCount > 0 && <span className="notification-badge">{unreadCount > 9 ? '9+' : unreadCount}</span>}
              </Link>
            ) : <Link to="/login" className="header-signin">Sign in <span aria-hidden="true">↗</span></Link>}
            {user && <span className={`account-role-badge ${user.role === 'admin' ? 'role-admin' : 'role-customer'}`}>{user.role === 'admin' ? 'ADMIN' : 'CUSTOMER'}</span>}
            <div className="topbar-avatar" aria-hidden="true">{user?.name?.slice(0, 1).toUpperCase() || 'R'}</div>
          </div>
        </div>
      </header>
      <main className="main-content">{children}</main>
      <nav className="tabbar" aria-label="Main navigation">
        <div className="tabbar-inner">{navItems.map(item => (
          <NavLink key={item.to} to={item.to} end={item.to === '/'} className={({ isActive }) => `tab-item ${isActive ? 'tab-active' : ''}`}>
            <span className="tab-icon" aria-hidden="true">{item.icon}</span><span>{item.label}</span>
            {item.label === 'Updates' && unreadCount > 0 && <span className="tab-unread" aria-label={`${unreadCount} unread`} />}
          </NavLink>
        ))}</div>
      </nav>
    </div>
  );
}

function HomePage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [services, setServices] = useState([]);
  const [category, setCategory] = useState('All');
  const [loading, setLoading] = useState(true);
  const [bookingService, setBookingService] = useState(null);

  const loadServices = useCallback(async () => {
    try {
      const result = await apiRequest('services');
      setServices(result.services || []);
    } catch (error) {
      showToast(error.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);
  useEffect(() => {
    if (user?.role === 'admin') {
      setLoading(false);
      return;
    }
    loadServices();
  }, [loadServices, user?.role]);

  const visibleServices = category === 'All' ? services : services.filter(service => service.category === category);
  const openBooking = service => {
    if (!user) {
      showToast('Sign in to request a repair.', 'error');
      navigate('/login', { state: { from: { pathname: '/repairs' } } });
      return;
    }
    setBookingService(service || {});
  };

  if (user?.role === 'admin') return <AdminDashboard />;

  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <span className="eyebrow"><span className="eyebrow-dot" /> REPAIR WITH CONFIDENCE</span>
          <h1>Good tech deserves<br />a <em>second life.</em></h1>
          <p>From a cracked screen to a slow laptop, our local experts make getting it fixed feel easy.</p>
          <div className="hero-actions"><ActionButton onClick={() => openBooking()}>Book a repair <span aria-hidden="true">↗</span></ActionButton><a className="text-link" href="#services">Explore services <span aria-hidden="true">↓</span></a></div>
          <div className="hero-proof"><span className="proof-avatars"><i>R</i><i>F</i><i>✓</i></span><span>Trusted care for the tech you count on</span></div>
        </div>
        <div className="hero-art" aria-hidden="true"><div className="art-orbit orbit-one" /><div className="art-orbit orbit-two" /><div className="art-sun">✳</div><div className="art-device"><div className="device-screen"><span>R</span><i>device health<br /><b>looking good</b></i><div className="device-wave" /></div><div className="device-side" /></div><div className="art-sparkle sparkle-one">✦</div><div className="art-sparkle sparkle-two">✳</div><div className="art-label">FIXED WITH CARE <span>✦</span></div></div>
      </section>

      <section className="trust-strip" aria-label="RigiFix benefits">
        <span><b>✳</b> Skilled local technicians</span><span><b>◷</b> Clear repair updates</span><span><b>♡</b> Care you can count on</span>
      </section>

      <section className="services-section" id="services">
        <PageHeading eyebrow="WHAT CAN WE FIX?" title="A little help for your tech" description="Choose a service to get started. Not sure what you need? We can figure it out together." action={<a href="#services" className="subtle-link">View all services <span aria-hidden="true">↗</span></a>} />
        <div className="filter-row" role="group" aria-label="Filter services by category">{categories.map(item => <button key={item} type="button" className={`filter-chip ${category === item ? 'filter-selected' : ''}`} onClick={() => setCategory(item)} aria-pressed={category === item}>{item}</button>)}</div>
        {loading ? <LoadingScreen message="Finding the right services…" /> : (
          <div className="service-grid">{visibleServices.map(service => <ServiceCard key={service.id} service={service} onSelect={openBooking} />)}</div>
        )}
      </section>
      <section className="track-banner">
        <div className="track-icon">⌁</div><div><span className="eyebrow">ALREADY BOOKED?</span><h2>Your repair, in the loop.</h2><p>Keep an eye on progress and get updates at every step.</p></div><ActionButton variant="light" onClick={() => user ? navigate('/repairs') : navigate('/login')}>Track your repair <span aria-hidden="true">↗</span></ActionButton>
      </section>
      <footer className="site-footer"><Link to="/" className="brand"><span className="brand-mark">R</span><span>Rigi<span className="brand-light">Fix</span></span></Link><span>Thoughtful repairs for everyday tech.</span><span>© {new Date().getFullYear()} RigiFix</span></footer>
      {bookingService !== null && <BookingModal service={bookingService} onClose={() => setBookingService(null)} />}
    </>
  );
}

function BookingModal({ service, onClose }) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [services, setServices] = useState([]);
  const [form, setForm] = useState({ service: service?.id ?? '', device: '', issue: '', customer: user?.name || '', phone: user?.phone || '' });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiRequest('services').then(result => setServices(result.services || [])).catch(error => showToast(error.message, 'error'));
  }, [showToast]);
  useEffect(() => {
    setForm(current => ({ ...current, service: service?.id ?? current.service, customer: user?.name || current.customer, phone: user?.phone || current.phone }));
  }, [service, user]);

  const update = event => setForm(current => ({ ...current, [event.target.name]: event.target.value }));
  const submit = async event => {
    event.preventDefault();
    if (!user) {
      onClose();
      showToast('Sign in to request a repair.', 'error');
      navigate('/login');
      return;
    }
    setSaving(true);
    try {
      await apiRequest('repairs', { method: 'POST', body: form });
      onClose();
      showToast('Repair request sent.');
      navigate('/repairs');
    } catch (error) {
      showToast(error.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={event => event.target === event.currentTarget && onClose()}>
      <section className="booking-modal" role="dialog" aria-modal="true" aria-labelledby="booking-title">
        <button className="modal-close" type="button" onClick={onClose} aria-label="Close booking form">×</button>
        <span className="eyebrow">LET'S GET IT SORTED</span><h2 id="booking-title">Request a repair</h2><p>Tell us a little about your device and we’ll take it from here.</p>
        <form className="form-stack" onSubmit={submit}>
          <label>Service<select name="service" value={form.service} onChange={update} required><option value="">Choose a service</option>{services.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
          <label>Device<input name="device" value={form.device} onChange={update} placeholder="e.g. iPhone 14, Dell XPS 13" required maxLength={180} /></label>
          <label>What seems to be the issue?<textarea name="issue" value={form.issue} onChange={update} placeholder="Tell us what happened…" required maxLength={4000} rows="3" /></label>
          <div className="form-row"><label>Your name<input name="customer" value={form.customer} onChange={update} required maxLength={120} /></label><label>Phone<input name="phone" value={form.phone} onChange={update} required maxLength={40} /></label></div>
          <ActionButton type="submit" disabled={saving}>{saving ? 'Sending request…' : 'Send repair request'} <span aria-hidden="true">↗</span></ActionButton>
        </form>
      </section>
    </div>
  );
}

function RepairsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();
  const highlightedRepairId = searchParams.get('repair');
  const [repairs, setRepairs] = useState([]);
  const [statusFilter, setStatusFilter] = useState(null);
  const [loading, setLoading] = useState(true);
  const pollingErrorReported = useRef(false);

  const loadRepairs = useCallback(async (silent = false) => {
    try {
      const result = await apiRequest('repairs');
      setRepairs(result.repairs || []);
      pollingErrorReported.current = false;
    } catch (error) {
      if (error.status !== 401 && (!silent || !pollingErrorReported.current)) {
        showToast(error.message, 'error');
      }
      pollingErrorReported.current = true;
    } finally {
      setLoading(false);
    }
  }, [showToast]);
  useEffect(() => {
    loadRepairs();
    const interval = window.setInterval(() => loadRepairs(true), 15000);
    return () => window.clearInterval(interval);
  }, [loadRepairs]);

  useEffect(() => {
    if (loading || !highlightedRepairId) return;
    document.getElementById(`repair-${highlightedRepairId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [loading, highlightedRepairId, repairs.length]);

  const advance = async repair => {
    const nextStatus = repair.status + 1;
    try {
      await apiRequest('repairs/status', { method: 'POST', body: { id: repair.id, status: nextStatus } });
      showToast(`Customer notified: ${stageNames[nextStatus]}`);
      loadRepairs(true);
    } catch (error) {
      showToast(error.message, 'error');
    }
  };

  const visibleRepairs = repairs
    .filter(repair => statusFilter === null || repair.status === statusFilter)
    .slice()
    .sort((a, b) => {
      if (user?.role === 'admin') {
        const aCompleted = a.status === 4;
        const bCompleted = b.status === 4;
        if (aCompleted !== bCompleted) return aCompleted ? 1 : -1;
        return new Date(a.status_updated_at || a.created_at) - new Date(b.status_updated_at || b.created_at);
      }
      return new Date(b.created_at) - new Date(a.created_at);
    });

  return (
    <>
      <PageHeading eyebrow={user?.role === 'admin' ? 'REPAIR WORKSPACE' : 'YOUR REPAIR JOURNEY'} title={user?.role === 'admin' ? 'Repair requests' : 'Your repairs'} description={user?.role === 'admin' ? 'Keep every repair moving and customers in the loop.' : 'The latest on the devices you’ve trusted us with.'} action={user?.role === 'admin' ? <Link className="button button-light" to="/customers">Customer directory <span aria-hidden="true">↗</span></Link> : <Link className="button button-primary" to="/">Request a repair <span aria-hidden="true">↗</span></Link>} />
      {user?.role === 'admin' && !loading && repairs.length > 0 && <div className="repair-filters" role="group" aria-label="Filter repair requests">{repairStatusFilters.map(filter => <button key={filter.label} type="button" className={`filter-chip ${statusFilter === filter.status ? 'filter-selected' : ''}`} onClick={() => setStatusFilter(filter.status)} aria-pressed={statusFilter === filter.status}>{filter.label} <span>{filter.status === null ? repairs.length : repairs.filter(repair => repair.status === filter.status).length}</span></button>)}</div>}
      {loading ? <LoadingScreen message="Loading repair requests…" /> : repairs.length === 0 ? <EmptyState title="Nothing on the bench yet" icon="⌁">{user?.role === 'admin' ? 'Repair requests from customers will appear here.' : 'When you request a repair, you’ll see its progress here.'}</EmptyState> : visibleRepairs.length === 0 ? <EmptyState title="No repairs at this stage" icon="✓">Choose another status filter to review other jobs.</EmptyState> : (
        <div className="repairs-list">{visibleRepairs.map(repair => <RepairCard key={repair.id} repair={repair} isHighlighted={String(repair.id) === highlightedRepairId} isAdmin={user?.role === 'admin'} onAdvance={() => advance(repair)} onRefresh={() => loadRepairs(true)} />)}</div>
      )}
      {user?.role === 'customer' && repairs.length > 0 && <div className="center-action"><Link className="button button-light" to="/">Request another repair <span aria-hidden="true">↗</span></Link></div>}
    </>
  );
}

function RepairCard({ repair, isAdmin, isHighlighted, onAdvance, onRefresh }) {
  const { showToast } = useToast();
  const [feedback, setFeedback] = useState('');
  const [saving, setSaving] = useState(false);
  const sendFeedback = async event => {
    event.preventDefault();
    setSaving(true);
    try {
      await apiRequest('repairs/feedback', { method: 'POST', body: { id: repair.id, feedback } });
      setFeedback('');
      showToast('Feedback sent to the customer.');
      onRefresh();
    } catch (error) {
      showToast(error.message, 'error');
    } finally {
      setSaving(false);
    }
  };
  const history = [...(repair.history || [])].reverse();
  const feedbackHistory = [...(repair.feedback_history || [])].reverse();
  const stageAge = isAdmin && repair.status < 4 ? formatStageAge(repair.status_updated_at || repair.created_at) : null;
  return (
    <article id={`repair-${repair.id}`} className={`repair-card ${isHighlighted ? 'repair-card-highlighted' : ''}`}>
      <div className="repair-card-head"><div><span className="ticket-label">TICKET · {repair.ticket}</span><h2>{repair.service}</h2><p>{repair.device} <span>·</span> {repair.customer_name}</p>{isAdmin && <div className="repair-customer-contact">{repair.customer_email && <a href={`mailto:${repair.customer_email}`}>{repair.customer_email}</a>}{repair.phone && <a href={`tel:${repair.phone.replace(/[^\d+]/g, '')}`}>{repair.phone}</a>}</div>}</div><div className="repair-status-summary"><span className={`status-pill status-${repair.status}`}>{stageNames[repair.status] || 'Request received'}</span>{stageAge && <span className="status-age">In this stage: {stageAge}</span>}</div></div>
      <StatusPipeline status={repair.status} />
      <div className="repair-details"><div><span className="detail-label">ISSUE</span><p>{repair.issue}</p></div><div><span className="detail-label">REQUESTED</span><p>{new Date(repair.created_at).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}</p></div></div>
      {feedbackHistory.length > 0 ? <div className="feedback-note"><span className="eyebrow">{isAdmin ? 'CUSTOMER COMMUNICATION HISTORY' : 'FEEDBACK FROM RIGIFIX'}</span><ol className="feedback-history-list">{feedbackHistory.map((item, index) => <li key={`${item.created_at}-${index}`}><span className="eyebrow">{isAdmin && index === 0 ? 'LAST FEEDBACK SENT' : ''}</span><p>{item.feedback}</p><time>{new Date(item.created_at).toLocaleString()}</time></li>)}</ol></div> : repair.admin_note && <div className="feedback-note"><span className="eyebrow">{isAdmin ? 'LAST FEEDBACK SENT' : 'FEEDBACK FROM RIGIFIX'}</span><p>{repair.admin_note}</p></div>}
      <div className="history-block"><h3>Repair updates</h3>{history.length ? <ol className="history-list">{history.map((item, index) => <li key={`${item.created_at}-${index}`}><span className="history-dot" /><div><strong>{item.label}</strong><p>{item.note}</p><time>{new Date(item.created_at).toLocaleString()}</time></div></li>)}</ol> : <p className="muted-copy">{repair.status_note}</p>}</div>
      {isAdmin && <div className="admin-repair-actions">
        {repair.status < 4 && <ActionButton onClick={onAdvance}>{repairAdvanceLabels[repair.status]} <span aria-hidden="true">→</span></ActionButton>}
        <form className="feedback-form" onSubmit={sendFeedback}><label htmlFor={`feedback-${repair.id}`}>Send customer feedback</label><textarea id={`feedback-${repair.id}`} value={feedback} onChange={event => setFeedback(event.target.value)} maxLength={2000} rows="2" placeholder="Share an update or helpful detail…" /><div className="feedback-submit"><span>{feedback.length}/2000</span><ActionButton variant="light" type="submit" disabled={!feedback.trim() || saving}>{saving ? 'Sending…' : 'Send feedback'}</ActionButton></div></form>
      </div>}
    </article>
  );
}

function UpdatesPage() {
  const { showToast } = useToast();
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const result = await apiRequest('notifications');
        if (active) setNotifications(result.notifications || []);
        await apiRequest('notifications/read', { method: 'POST' });
        if (active) setNotifications(current => current.map(item => ({ ...item, is_read: true })));
      } catch (error) {
        if (active) showToast(error.message, 'error');
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => { active = false; };
  }, [showToast]);
  return (
    <>
      <PageHeading eyebrow="KEEPING YOU IN THE LOOP" title="Updates" description="Good things (and repair progress) worth knowing about." />
      {loading ? <LoadingScreen message="Loading your updates…" /> : notifications.length === 0 ? <EmptyState title="You're all caught up" icon="✓">Any updates about your repairs will show up here.</EmptyState> : (
        <div className="notification-list">{notifications.map(item => <article className={`notification-card ${item.is_read ? '' : 'notification-unread'}`} key={item.id}><span className="notification-icon">✳</span><div className="notification-content"><h2>{item.title}</h2><p>{item.message}</p><time>{new Date(item.created_at).toLocaleString()}</time>{item.repair_id && <Link className="notification-action" to={`/repairs?repair=${item.repair_id}`}>Open repair <span aria-hidden="true">↗</span></Link>}</div>{!item.is_read && <span className="unread-dot" aria-label="Unread" />}</article>)}</div>
      )}
    </>
  );
}

function ProfilePage() {
  const { user, signOut } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [signingOut, setSigningOut] = useState(false);
  const logout = async () => {
    setSigningOut(true);
    await signOut();
    showToast('You have signed out.');
    navigate('/login', { replace: true });
  };
  return (
    <div className="profile-layout">
      <PageHeading eyebrow="YOUR ACCOUNT" title="Profile" description="Your RigiFix account details and preferences." />
      <section className="profile-card"><div className="profile-avatar">{user?.name?.slice(0, 1).toUpperCase()}</div><div className="profile-info"><span className="eyebrow">{user?.role === 'admin' ? 'RIGIFIX ADMIN' : 'RIGIFIX CUSTOMER'}</span><h2>{user?.name}</h2><p>{user?.email}</p>{user?.phone && <p>{user.phone}</p>}</div></section>
      <section className="profile-card feature-card"><span className="feature-mark">✳</span><div><h2>The RigiFix promise</h2><ul><li>Thoughtful, skilled local technicians</li><li>Clear updates as your repair progresses</li><li>Care for the devices you depend on</li></ul></div></section>
      {user?.role === 'admin' && <Link className="admin-tools-card" to="/customers"><span className="admin-tools-icon">♧</span><span><strong>Admin tools</strong><small>Manage repairs, customers, and admin access</small></span><span aria-hidden="true">↗</span></Link>}
      {user?.role === 'admin' && <OneTimeAdditionalAdminForm />}
      <ChangePasswordForm />
      <div className="profile-actions"><ActionButton variant="light" onClick={logout} disabled={signingOut}>{signingOut ? 'Signing out…' : 'Sign out'} <span aria-hidden="true">↗</span></ActionButton><span>RigiFix Web · Version 1.0</span></div>
    </div>
  );
}

function OneTimeAdditionalAdminForm() {
  const { showToast } = useToast();
  const [available, setAvailable] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '', confirm: '' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    apiRequest('admin/additional-admin')
      .then(({ available: canCreate }) => {
        if (active) setAvailable(canCreate);
      })
      .catch(requestError => {
        if (active) setLoadError(requestError.message);
      });
    return () => { active = false; };
  }, []);

  const update = event => setForm(current => ({ ...current, [event.target.name]: event.target.value }));
  const submit = async event => {
    event.preventDefault();
    setError('');
    if (form.password.length < 10) {
      setError('Admin password must be at least 10 characters.');
      return;
    }
    if (form.password !== form.confirm) {
      setError('Passwords do not match.');
      return;
    }
    setSaving(true);
    try {
      const { user: createdAdmin } = await apiRequest('admin/additional-admin', {
        method: 'POST',
        body: { name: form.name, email: form.email, phone: form.phone, password: form.password }
      });
      setForm({ name: '', email: '', phone: '', password: '', confirm: '' });
      setAvailable(false);
      showToast(`Admin account created for ${createdAdmin.email}.`);
    } catch (requestError) {
      setError(requestError.message);
      if (requestError.status === 409) setAvailable(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="profile-password-card">
      <div><span className="eyebrow">ADMIN ACCESS</span><h2>One-time additional admin</h2><p>{available === false ? 'The one-time additional admin account has already been created.' : 'Create one additional administrator account. This option closes permanently after successful creation.'}</p></div>
      {available === null ? <p className={loadError ? 'form-error' : 'muted-copy'} role={loadError ? 'alert' : 'status'}>{loadError || 'Checking admin account availability…'}</p> : available ? (
        <form className="form-stack" onSubmit={submit}>
          {error && <div className="form-error" role="alert">{error}</div>}
          <label htmlFor="additional-admin-name">Name<input id="additional-admin-name" name="name" autoComplete="name" value={form.name} onChange={update} required maxLength={120} /></label>
          <label htmlFor="additional-admin-email">Email<input id="additional-admin-email" name="email" type="email" autoComplete="email" value={form.email} onChange={update} required maxLength={190} /></label>
          <label htmlFor="additional-admin-phone">Phone<input id="additional-admin-phone" name="phone" type="tel" autoComplete="tel" value={form.phone} onChange={update} required maxLength={40} /></label>
          <label htmlFor="additional-admin-password">Password<PasswordField id="additional-admin-password" name="password" autoComplete="new-password" value={form.password} onChange={update} minLength={12} required /></label>
          <label htmlFor="confirm-additional-admin-password">Confirm password<PasswordField id="confirm-additional-admin-password" name="confirm" autoComplete="new-password" value={form.confirm} onChange={update} minLength={12} required /></label>
          <ActionButton type="submit" disabled={saving}>{saving ? 'Creating admin…' : 'Create one additional admin'}</ActionButton>
        </form>
      ) : <p className="muted-copy" role="status">No further admin accounts can be created through this one-time action.</p>}
    </section>
  );
}

function ChangePasswordForm() {
  const { showToast } = useToast();
  const [form, setForm] = useState({ current_password: '', new_password: '', confirm_password: '' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const update = event => setForm(current => ({ ...current, [event.target.name]: event.target.value }));
  const submit = async event => {
    event.preventDefault();
    setError('');
    if (form.new_password.length < 8) {
      setError('Your new password must be at least 8 characters.');
      return;
    }
    if (form.new_password !== form.confirm_password) {
      setError('The new passwords do not match.');
      return;
    }
    setSaving(true);
    try {
      const { message } = await apiRequest('auth/change-password', {
        method: 'POST',
        body: { current_password: form.current_password, new_password: form.new_password }
      });
      setForm({ current_password: '', new_password: '', confirm_password: '' });
      showToast(message);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="profile-password-card">
      <div><span className="eyebrow">ACCOUNT SECURITY</span><h2>Change password</h2><p>Choose a password only you know. Other signed-in sessions will be revoked.</p></div>
      <form className="form-stack" onSubmit={submit}>
        {error && <div className="form-error" role="alert">{error}</div>}
        <label htmlFor="current-password">Current password<PasswordField id="current-password" name="current_password" autoComplete="current-password" value={form.current_password} onChange={update} required /></label>
        <label htmlFor="new-password">New password<PasswordField id="new-password" name="new_password" autoComplete="new-password" value={form.new_password} onChange={update} minLength={8} required /></label>
        <label htmlFor="confirm-new-password">Confirm new password<PasswordField id="confirm-new-password" name="confirm_password" autoComplete="new-password" value={form.confirm_password} onChange={update} required /></label>
        <ActionButton type="submit" disabled={saving}>{saving ? 'Changing password…' : 'Change password'}</ActionButton>
      </form>
    </section>
  );
}

function AdminDashboard() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [repairs, setRepairs] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    Promise.all([apiRequest('repairs'), apiRequest('admin/customers'), apiRequest('notifications')])
      .then(([repairResult, customerResult, notificationResult]) => {
        if (!active) return;
        setRepairs(repairResult.repairs || []);
        setCustomers(customerResult.customers || []);
        setUnread((notificationResult.notifications || []).filter(item => !item.is_read).length);
      })
      .catch(error => { if (active) showToast(error.message, 'error'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [showToast]);
  const counts = useMemo(() => ({
    total: repairs.length,
    new: repairs.filter(item => item.status === 0).length,
    progress: repairs.filter(item => item.status === 1 || item.status === 2).length,
    ready: repairs.filter(item => item.status === 3).length
  }), [repairs]);
  return (
    <>
      <section className="dashboard-welcome"><div><span className="eyebrow">RIGIFIX WORKSPACE <span className="dashboard-admin-badge">ADMIN</span></span><h1>Good to see you, {user?.name?.split(' ')[0]}.</h1><p>Here’s what’s happening across the repair desk today.</p></div><div className="welcome-stat-group"><div className="welcome-stats"><span className="welcome-stat-icon">✳</span><div><strong>{unread}</strong><small>unread updates</small></div></div><div className="welcome-stats"><span className="welcome-stat-icon customers-stat-icon">♧</span><div><strong>{customers.length}</strong><small>total customers</small></div></div></div></section>
      <PageHeading eyebrow="AT A GLANCE" title="Repair overview" description="A quick snapshot of the work in progress." />
      {loading ? <LoadingScreen message="Gathering your dashboard…" /> : <>
        <div className="kpi-grid">
          <KpiCard icon="⌁" label="Total requests" value={counts.total} tone="green" />
          <KpiCard icon="✳" label="New requests" value={counts.new} tone="orange" />
          <KpiCard icon="◷" label="In progress" value={counts.progress} tone="blue" />
          <KpiCard icon="✓" label="Ready for pickup" value={counts.ready} tone="lilac" />
        </div>
        <section className="dashboard-lower"><div className="recent-panel"><div className="panel-heading"><div><span className="eyebrow">FRESH OFF THE BENCH</span><h2>Recent requests</h2></div><Link to="/repairs" className="subtle-link">All repairs ↗</Link></div>
          {repairs.length ? <div className="recent-list">{[...repairs].sort((a, b) => new Date(b.updated_at || b.created_at) - new Date(a.updated_at || a.created_at)).slice(0, 3).map(repair => <div className="recent-row" key={repair.id}><span className="recent-avatar">{repair.customer_name?.slice(0, 1)}</span><div className="recent-detail"><strong>{repair.customer_name}</strong><span>{repair.device} · {repair.service}</span></div><span className={`status-pill status-${repair.status}`}>{stageNames[repair.status]}</span></div>)}</div> : <p className="muted-copy">No repair requests yet.</p>}
        </div><div className="quick-panel"><span className="eyebrow">QUICK ACTIONS</span><h2>Where to next?</h2><Link to="/repairs" className="quick-link"><span className="quick-icon">⌁</span><span><strong>Manage repairs</strong><small>Review all requests and update progress</small></span><span>↗</span></Link><Link to="/customers" className="quick-link"><span className="quick-icon">♧</span><span><strong>Customer directory</strong><small>{customers.length} registered customers</small></span><span>↗</span></Link></div></section>
      </>}
    </>
  );
}

function KpiCard({ icon, label, value, tone }) {
  return <article className="kpi-card"><span className={`kpi-icon kpi-${tone}`}>{icon}</span><span className="kpi-label">{label}</span><strong>{value}</strong><span className="kpi-caption">All-time overview</span></article>;
}

function PasswordField({ id, name, value, onChange, autoComplete, minLength, required }) {
  const [visible, setVisible] = useState(false);
  return (
    <span className="password-field">
      <input
        id={id}
        name={name}
        type={visible ? 'text' : 'password'}
        autoComplete={autoComplete}
        value={value}
        onChange={onChange}
        minLength={minLength}
        required={required}
      />
      <button
        className="password-toggle"
        type="button"
        aria-label={`${visible ? 'Hide' : 'Show'} ${name === 'confirm' ? 'confirmation password' : 'password'}`}
        aria-pressed={visible}
        onClick={() => setVisible(current => !current)}
      >
        {visible ? 'Hide' : 'Show'}
      </button>
    </span>
  );
}

function CustomersPage() {
  const { showToast } = useToast();
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    apiRequest('admin/customers')
      .then(result => setCustomers(result.customers || []))
      .catch(error => showToast(error.message, 'error'))
      .finally(() => setLoading(false));
  }, [showToast]);
  return (
    <>
      <PageHeading eyebrow="COMMUNITY" title="Customers" description="People who trust RigiFix with the tech they love." />
      {loading ? <LoadingScreen message="Loading customers…" /> : customers.length === 0 ? <EmptyState title="Your community starts here" icon="♧">New customers will appear here when they create an account.</EmptyState> : (
        <div className="customers-panel"><div className="customer-table-head"><span>Customer</span><span>Contact</span><span>Joined</span></div>{customers.map(customer => <article className="customer-row" key={customer.id}><div className="customer-name"><span className="customer-avatar">{customer.name.slice(0, 1).toUpperCase()}</span><strong>{customer.name}</strong></div><div className="customer-contact"><a href={`mailto:${customer.email}`}>{customer.email}</a><a href={`tel:${customer.phone.replace(/[^\d+]/g, '')}`}>{customer.phone}</a></div><time>{new Date(customer.created_at).toLocaleDateString()}</time></article>)}</div>
      )}
    </>
  );
}

function LoginPage() {
  const { user, signIn, signOut } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: getSavedLoginEmail(), password: '' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [adminSetupAvailable, setAdminSetupAvailable] = useState(false);

  useEffect(() => {
    let active = true;
    apiRequest('auth/admin-setup')
      .then(({ available }) => {
        if (active) setAdminSetupAvailable(available);
      })
      .catch(requestError => {
        if (active) showToast(requestError.message, 'error');
      });
    return () => { active = false; };
  }, [showToast]);

  const update = event => setForm(current => ({ ...current, [event.target.name]: event.target.value }));
  const switchAccount = async () => {
    setSwitching(true);
    await signOut();
    setSwitching(false);
    showToast('Signed out. Sign in with the other account.');
  };
  const submit = async event => {
    event.preventDefault(); setError(''); setSaving(true);
    try {
      const result = await apiRequest('auth/login', { method: 'POST', body: form });
      signIn(result.token, result.user, form.email);
      navigate(result.user.role === 'admin' ? '/' : (location.state?.from?.pathname || '/'), { replace: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally { setSaving(false); }
  };
  if (user) return (
    <AuthShell title="Already signed in." subtitle={`You’re signed in as ${user.email} (${user.role === 'admin' ? 'Admin' : 'Customer'}).`}>
      <div className="form-stack">
        <ActionButton type="button" onClick={switchAccount} disabled={switching}>{switching ? 'Signing out…' : 'Sign out to switch account'}</ActionButton>
        <Link className="button button-light" to="/">Continue to dashboard</Link>
      </div>
    </AuthShell>
  );
  return <AuthShell title="Welcome back." subtitle="Sign in to keep your repairs moving."><form className="form-stack" onSubmit={submit} noValidate>
    {error && <div className="form-error" role="alert">{error}</div>}
    <label>Email address<input name="email" type="email" autoComplete="email" value={form.email} onChange={update} placeholder="you@example.com" required /></label>
    <label htmlFor="login-password">Password<PasswordField id="login-password" name="password" autoComplete="current-password" value={form.password} onChange={update} required /></label>
    <div className="auth-links"><Link to="/reset-password">Forgot password?</Link></div>
    <ActionButton type="submit" disabled={saving}>{saving ? 'Signing in…' : 'Sign in'} <span aria-hidden="true">↗</span></ActionButton>
    <p className="auth-switch">New to RigiFix? <Link to="/register">Create an account</Link></p>
    {adminSetupAvailable && <p className="auth-switch">First-time setup? <Link to="/setup-admin">Create the initial admin account</Link></p>}
  </form></AuthShell>;
}

function AdminSetupPage() {
  const { user, signIn } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [available, setAvailable] = useState(null);
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '', confirm: '' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    apiRequest('auth/admin-setup')
      .then(({ available: canCreateAdmin }) => {
        if (active) setAvailable(canCreateAdmin);
      })
      .catch(requestError => {
        if (active) {
          setError(requestError.message);
          setAvailable(false);
        }
      });
    return () => { active = false; };
  }, []);

  const update = event => setForm(current => ({ ...current, [event.target.name]: event.target.value }));
  const submit = async event => {
    event.preventDefault();
    setError('');
    if (form.password.length < 12) {
      setError('Admin password must be at least 12 characters.');
      return;
    }
    if (form.password !== form.confirm) {
      setError('Passwords do not match.');
      return;
    }
    setSaving(true);
    try {
      const result = await apiRequest('auth/admin-setup', {
        method: 'POST',
        body: { name: form.name, email: form.email, phone: form.phone, password: form.password }
      });
      signIn(result.token, result.user, form.email);
      showToast('Initial administrator account created.');
      navigate('/', { replace: true });
    } catch (requestError) {
      setError(requestError.message);
      if (requestError.status === 409) setAvailable(false);
    } finally {
      setSaving(false);
    }
  };

  if (user) return <Navigate to="/" replace />;
  if (available === null) return <LoadingScreen message="Checking first-time administrator setup…" />;
  if (!available) return (
    <AuthShell title="Admin setup is closed." subtitle={error || 'The initial administrator account has already been created.'}>
      <p className="auth-switch"><Link to="/login">← Back to sign in</Link></p>
    </AuthShell>
  );
  return <AuthShell title="Set up your administrator account." subtitle="This one-time setup is available only before the first admin account exists."><form className="form-stack" onSubmit={submit}>
    {error && <div className="form-error" role="alert">{error}</div>}
    <label>Your name<input name="name" autoComplete="name" value={form.name} onChange={update} required maxLength={120} /></label>
    <label>Email address<input name="email" type="email" autoComplete="email" value={form.email} onChange={update} required maxLength={190} /></label>
    <label>Phone number<input name="phone" type="tel" autoComplete="tel" value={form.phone} onChange={update} required maxLength={40} /></label>
    <label htmlFor="initial-admin-password">Password<PasswordField id="initial-admin-password" name="password" autoComplete="new-password" value={form.password} onChange={update} minLength={10} required /></label>
    <label htmlFor="confirm-initial-admin-password">Confirm password<PasswordField id="confirm-initial-admin-password" name="confirm" autoComplete="new-password" value={form.confirm} onChange={update} minLength={10} required /></label>
    <ActionButton type="submit" disabled={saving}>{saving ? 'Creating admin…' : 'Create initial admin account'}</ActionButton>
    <p className="auth-switch"><Link to="/login">← Back to sign in</Link></p>
  </form></AuthShell>;
}

function RegisterPage() {
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '', confirm: '' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const update = event => setForm(current => ({ ...current, [event.target.name]: event.target.value }));
  const submit = async event => {
    event.preventDefault(); setError('');
    if (form.password.length < 8) { setError('Password must be at least 8 characters.'); return; }
    if (form.password !== form.confirm) { setError('Passwords do not match.'); return; }
    setSaving(true);
    try {
      await apiRequest('auth/register', { method: 'POST', body: { name: form.name, email: form.email, phone: form.phone, password: form.password } });
      setSavedLoginEmail(form.email);
      showToast('Account created. Please sign in.');
      navigate('/login');
    } catch (requestError) { setError(requestError.message); }
    finally { setSaving(false); }
  };
  return <AuthShell title="Let's get acquainted." subtitle="Create an account to book and track your repairs."><form className="form-stack" onSubmit={submit}>
    {error && <div className="form-error" role="alert">{error}</div>}
    <label>Your name<input name="name" autoComplete="name" value={form.name} onChange={update} required maxLength={120} /></label>
    <label>Email address<input name="email" type="email" autoComplete="email" value={form.email} onChange={update} required /></label>
    <label>Phone number<input name="phone" type="tel" autoComplete="tel" value={form.phone} onChange={update} required maxLength={40} /></label>
    <label htmlFor="register-password">Password<PasswordField id="register-password" name="password" autoComplete="new-password" value={form.password} onChange={update} minLength={8} required /></label>
    <label htmlFor="confirm-password">Confirm password<PasswordField id="confirm-password" name="confirm" autoComplete="new-password" value={form.confirm} onChange={update} required /></label>
    <ActionButton type="submit" disabled={saving}>{saving ? 'Creating account…' : 'Create account'} <span aria-hidden="true">↗</span></ActionButton>
    <p className="auth-switch">Already have an account? <Link to="/login">Sign in</Link></p>
  </form></AuthShell>;
}

function ResetPasswordPage() {
  const { showToast } = useToast();
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const submit = async event => {
    event.preventDefault(); setError(''); setSaving(true);
    try {
      const result = await apiRequest('auth/reset-password', { method: 'POST', body: { email } });
      showToast(result.message);
    } catch (requestError) { setError(requestError.message); }
    finally { setSaving(false); }
  };
  return <AuthShell title="A fresh start." subtitle="Enter your email to check if password recovery is available."><form className="form-stack" onSubmit={submit}>
    {error && <div className="form-error" role="alert">{error}</div>}
    <label>Email address<input type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} required /></label>
    <ActionButton type="submit" disabled={saving}>{saving ? 'Checking…' : 'Check recovery options'} <span aria-hidden="true">↗</span></ActionButton>
    <p className="auth-switch"><Link to="/login">← Back to sign in</Link></p>
  </form></AuthShell>;
}

function SetupPage() {
  return <main className="setup-page"><span className="brand-mark">R</span><span className="eyebrow">ALMOST READY</span><h1>Connect your RigiFix API</h1><p>{getApiSetupMessage()}</p><code>VITE_API_URL=http://localhost/Rigifx_web/api</code></main>;
}

export default function App() {
  const { loading } = useAuth();
  if (!apiConfigured) return <SetupPage />;
  if (loading) return <LoadingScreen />;
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/setup-admin" element={<AdminSetupPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/" element={<AppLayout><HomePage /></AppLayout>} />
      <Route path="/repairs" element={<ProtectedRoute><AppLayout><RepairsPage /></AppLayout></ProtectedRoute>} />
      <Route path="/updates" element={<ProtectedRoute><AppLayout><UpdatesPage /></AppLayout></ProtectedRoute>} />
      <Route path="/profile" element={<ProtectedRoute><AppLayout><ProfilePage /></AppLayout></ProtectedRoute>} />
      <Route path="/customers" element={<ProtectedRoute adminOnly><AppLayout><CustomersPage /></AppLayout></ProtectedRoute>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
