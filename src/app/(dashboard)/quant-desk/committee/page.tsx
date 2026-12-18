import { redirect } from 'next/navigation';

export default function CommitteeAuditDeskPage() {
  // Strategy Logic Sanitization & Risk Audit solely resides in Strategy Studio (/builder)
  redirect('/builder');
}
