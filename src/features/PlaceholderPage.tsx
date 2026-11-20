import { Hammer } from 'lucide-react';
import { EmptyState } from '@/components/ui/EmptyState';

interface Props {
  title: string;
  description: string;
  /** Build step from build-prompt-react-tailwind.md in which this screen is built. */
  step: number;
}

export default function PlaceholderPage({ title, description, step }: Props) {
  return (
    <div className="h-full overflow-auto p-6">
      <h1 className="text-xl font-semibold">{title}</h1>
      <EmptyState
        Icon={Hammer}
        title={`${title} is coming`}
        description={`${description} Planned for build step ${step}.`}
      />
    </div>
  );
}
