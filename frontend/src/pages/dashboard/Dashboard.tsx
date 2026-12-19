import { useNavigate } from "react-router-dom";
import { useSession } from "@/lib/session";
import { useEffect, useState } from "react";

export default function Dashboard() {
  const navigate = useNavigate();
  const { data: session, status } = useSession();
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (status === 'unauthenticated') {
      navigate('/auth/signin');
    } else if (status === 'authenticated') {
      // Redirect based on user role
      const role = (session?.user as any)?.role;

      if (role === 'ADMIN') {
        navigate('/dashboard/admin');
      } else if (role === 'DEPARTMENT_HEAD' || role === 'DEPARTMENT') {
        navigate('/dashboard/department');
      } else if (role === 'DEPARTMENT_STAFF') {
        navigate('/dashboard/staff');
      } else {
        navigate('/dashboard/user');
      }

      setIsLoading(false);
    }
  }, [status, session, navigate]);

  if (status === 'loading' || isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mx-auto"></div>
          <p className="mt-4 text-gray-600">Loading your dashboard...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="text-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mx-auto"></div>
        <p className="mt-4 text-gray-600">Redirecting you to the right dashboard...</p>
      </div>
    </div>
  );
}