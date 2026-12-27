import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SourcePage } from '../../../components/source-page';
import { getPolicy } from '../../../lib/repositories/pages';
import policyData from '../../../../data/policies/index.json';

interface PolicyPageProps {
  params: Promise<{ handle: string }>;
}

export function generateStaticParams() {
  return policyData.map((policy) => ({ handle: policy.handle }));
}

export async function generateMetadata({ params }: PolicyPageProps): Promise<Metadata> {
  const { handle } = await params;
  const policy = await getPolicy(handle);
  if (!policy) return {};
  return { title: policy.metaTitle, description: policy.description };
}

export default async function PolicyPage({ params }: PolicyPageProps) {
  const { handle } = await params;
  const policy = await getPolicy(handle);
  if (!policy) notFound();
  return <SourcePage document={policy} />;
}
