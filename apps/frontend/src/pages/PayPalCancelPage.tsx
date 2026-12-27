import { Link, useSearchParams } from 'react-router-dom';
import { XCircle } from 'lucide-react';

export default function PayPalCancelPage() {
  const [searchParams] = useSearchParams();
  const type = searchParams.get('type');
  const onboarding = searchParams.get('onboarding') === 'true';

  const backTo =
    type === 'foundational'
      ? onboarding
        ? '/onboarding/route'
        : '/dashboard/foundational'
      : type === 'verification'
        ? '/getstarted/business?resume=plan'
        : onboarding
          ? '/pricing'
          : '/dashboard';

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-6 pt-32 pb-24">
      <div className="bg-white border border-gray-100 rounded-[3rem] p-14 shadow-sm max-w-md w-full text-center">
        <div className="w-20 h-20 bg-amber-50 rounded-full flex items-center justify-center mx-auto mb-6">
          <XCircle className="w-10 h-10 text-amber-500" />
        </div>
        <h2 className="text-2xl font-black text-gray-900 mb-2">Payment cancelled</h2>
        <p className="text-gray-500 font-medium mb-6">
          No charge was made. You can return and try again whenever you are ready.
        </p>
        <Link
          to={backTo}
          className="inline-block px-8 py-4 bg-brand-blue text-white rounded-2xl font-bold hover:bg-blue-600 transition-all"
        >
          Continue
        </Link>
      </div>
    </div>
  );
}
