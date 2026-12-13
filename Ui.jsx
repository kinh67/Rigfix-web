import { Link } from 'react-router-dom';

export function ActionButton({ children, variant = 'primary', className = '', ...props }) {
  return <button className={`button button-${variant} ${className}`} {...props}>{children}</button>;
}

export function EmptyState({ icon = '✳', title, children, action }) {
  return (
    <div className="empty-state">
      <span className="empty-icon" aria-hidden="true">{icon}</span>
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

const stages = ['Request received', 'Diagnosing', 'In repair', 'Ready for pickup', 'Completed'];

export function StatusPipeline({ status = 0 }) {
  const activeStage = Math.max(0, Math.min(4, Number(status) || 0));
  return (
    <div className="pipeline" aria-label={`Repair progress: ${stages[activeStage]}`}>
      <div className="pipeline-track"><span style={{ width: `${activeStage * 25}%` }} /></div>
      <ol className="pipeline-stages">
        {stages.map((stage, index) => (
          <li className={index <= activeStage ? 'stage-active' : ''} key={stage}>
            <span className="stage-dot">{index < activeStage ? '✓' : index + 1}</span>
            <span className="stage-label">{stage}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function ServiceCard({ service, onSelect }) {
  return (
    <button className="service-card" type="button" onClick={() => onSelect(service)} aria-label={`Book ${service.name}`}>
      <span className="service-icon" aria-hidden="true">{service.icon || '🔧'}</span>
      <span className="service-category">{service.category}</span>
      <strong>{service.name}</strong>
      <span className="service-detail">{service.detail}</span>
      <span className="service-link">Book this service <span aria-hidden="true">↗</span></span>
    </button>
  );
}

export function LoadingScreen({ message = 'Getting things ready…' }) {
  return <div className="loading-screen" role="status"><span className="loader" />{message}</div>;
}

export function PageHeading({ eyebrow, title, description, action }) {
  return (
    <div className="page-heading">
      <div>{eyebrow && <span className="eyebrow">{eyebrow}</span>}<h1>{title}</h1>{description && <p>{description}</p>}</div>
      {action}
    </div>
  );
}

export function AuthShell({ children, title, subtitle }) {
  return (
    <main className="auth-page">
      <Link to="/" className="auth-brand" aria-label="RigiFix home"><span className="brand-mark">R</span> RigiFix</Link>
      <section className="auth-card">
        <span className="eyebrow">YOUR LOCAL REPAIR PARTNER</span>
        <h1>{title}</h1>
        <p className="auth-subtitle">{subtitle}</p>
        {children}
      </section>
      <p className="auth-footer">Good care. Great repairs. RigiFix.</p>
    </main>
  );
}
