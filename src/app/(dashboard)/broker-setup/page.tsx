import { redirect } from 'next/navigation';

export default function BrokerSetupRedirect() {
  redirect('/brokers');
}
