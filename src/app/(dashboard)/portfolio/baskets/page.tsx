import type { Metadata } from 'next';
import { BrokerBasketStudio } from '@/components/portfolio/BrokerBasketStudio';

export const metadata: Metadata = { title: 'Broker Basket Review', description: 'Prepare exact cash-equity orders for broker-hosted or manual review.' };
export default function BrokerBasketsPage() { return <BrokerBasketStudio />; }
