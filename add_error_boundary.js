const fs = require('fs');
const file = '/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx';
let code = fs.readFileSync(file, 'utf8');

const errorBoundary = `
import React from 'react';
class PreviewErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, errorInfo) {
    console.error("Preview rendering error:", error, errorInfo);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: 20, background: '#fee2e2', color: '#991b1b', borderRadius: 8 }}>
          <h3>Ошибка предпросмотра карточки</h3>
          <pre style={{ whiteSpace: 'pre-wrap', fontSize: 12 }}>{this.state.error?.toString()}</pre>
          <pre style={{ whiteSpace: 'pre-wrap', fontSize: 10 }}>{this.state.error?.stack}</pre>
        </div>
      );
    }
    return this.props.children;
  }
}
`;

if (!code.includes('PreviewErrorBoundary')) {
  code = code.replace('function ProductPreview(', errorBoundary + '\nfunction ProductPreview(');
  code = code.replace('<DepositOfferCard amount={500000} featured={false} item={item} />', '<PreviewErrorBoundary><DepositOfferCard amount={500000} featured={false} item={item} /></PreviewErrorBoundary>');
  code = code.replace('<DepositOfferModals amount={500000} item={item} />', '<PreviewErrorBoundary><DepositOfferModals amount={500000} item={item} /></PreviewErrorBoundary>');
  fs.writeFileSync(file, code);
}
