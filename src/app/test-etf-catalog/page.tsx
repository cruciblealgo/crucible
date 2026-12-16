'use client';

import { ETFCatalog } from '@/components/portfolio/ETFCatalog';
import type { DetailedAssetItem } from '@/lib/portfolio/etf-catalog-data';

export default function ETFCatalogTestPage() {
  const handleAddToPortfolio = (asset: DetailedAssetItem) => {
    console.log('Adding to portfolio:', asset.symbol);
    alert(`Added ${asset.symbol} to portfolio!`);
  };

  return (
    <div className="min-h-screen bg-qp-bg p-8">
      <div className="max-w-7xl mx-auto">
        <header className="mb-8">
          <h1 className="text-2xl font-bold text-qp-text mb-2">ETF Catalog Test</h1>
          <p className="text-qp-text-muted">
            Test page for the ETF Catalog component
          </p>
        </header>

        <ETFCatalog onAddToPortfolio={handleAddToPortfolio} />
      </div>
    </div>
  );
}
