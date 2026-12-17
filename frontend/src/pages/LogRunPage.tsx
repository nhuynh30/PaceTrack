import { Link } from 'react-router-dom';
import LogRunForm from '../components/LogRunForm';

export default function LogRunPage() {
  return (
    <div className="min-h-svh bg-gray-50 text-gray-900">
      <main className="mx-auto w-full max-w-xl px-4 py-8 sm:px-6">
        <Link to="/runs" className="mb-6 inline-flex text-sm font-medium text-orange-600 hover:text-orange-700">
          ← Activities
        </Link>
        <LogRunForm />
      </main>
    </div>
  );
}
