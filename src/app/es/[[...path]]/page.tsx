import { redirect } from 'next/navigation';

interface SpanishFallbackProps {
  params: Promise<{ path?: string[] }>;
}

export default async function SpanishFallbackPage({ params }: SpanishFallbackProps) {
  const { path = [] } = await params;
  redirect(`/${path.join('/')}`);
}
