import { useEffect } from "react";
import { Link, Route, Routes, useLocation } from "react-router-dom";
import ChatBot from "@/components/ChatBot";
import Navbar from "@/components/Navbar";
import Contact from "@/pages/Contact";
import Feedback from "@/pages/Feedback";
import Home from "@/pages/Home";
import Map from "@/pages/Map";
import SignIn from "@/pages/SignIn";
import SignUp from "@/pages/SignUp";
import SubmitReport from "@/pages/SubmitReport";
import TrackReport from "@/pages/TrackReport";
import AdminDashboard from "@/pages/dashboard/AdminDashboard";
import AdminReportDetail from "@/pages/dashboard/AdminReportDetail";
import Dashboard from "@/pages/dashboard/Dashboard";
import DepartmentDashboard from "@/pages/dashboard/DepartmentDashboard";
import DepartmentReportDetail from "@/pages/dashboard/DepartmentReportDetail";
import ReportDetail from "@/pages/dashboard/ReportDetail";
import StaffDashboard from "@/pages/dashboard/StaffDashboard";
import StaffReportDetail from "@/pages/dashboard/StaffReportDetail";
import UserDashboard from "@/pages/dashboard/UserDashboard";
import UserReportDetail from "@/pages/dashboard/UserReportDetail";

function NotFound() {
  return (
    <div className="px-6 pt-32 text-center text-foreground">
      <h1 className="text-3xl font-bold">Page not found</h1>
      <Link to="/" className="mt-4 inline-block text-primary hover:underline">Go to the home page</Link>
    </div>
  );
}

export default function App() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <div className="relative min-h-screen bg-background selection:bg-primary/10">
      <div className="fixed inset-0 -z-10 min-h-screen pointer-events-none">
        <div className="absolute inset-0 h-full bg-[radial-gradient(900px_600px_at_15%_10%,rgba(99,102,241,0.10),transparent_60%)]" />
        <div className="absolute inset-0 h-full bg-[radial-gradient(700px_500px_at_85%_20%,rgba(56,189,248,0.08),transparent_65%)]" />
        <div className="absolute inset-0 h-full bg-[conic-gradient(from_180deg_at_50%_10%,rgba(255,255,255,0.04),transparent_45%_85%,rgba(255,255,255,0.04))]" />
      </div>
      <Navbar />
      <main className="pt-16">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/submit-report" element={<SubmitReport />} />
          <Route path="/track-report" element={<TrackReport />} />
          <Route path="/map" element={<Map />} />
          <Route path="/feedback" element={<Feedback />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/auth/signin" element={<SignIn />} />
          <Route path="/auth/signup" element={<SignUp />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/dashboard/reports/:id" element={<ReportDetail />} />
          <Route path="/dashboard/admin" element={<AdminDashboard />} />
          <Route path="/dashboard/admin/reports/:id" element={<AdminReportDetail />} />
          <Route path="/dashboard/department" element={<DepartmentDashboard />} />
          <Route path="/dashboard/department/reports/:id" element={<DepartmentReportDetail />} />
          <Route path="/dashboard/staff" element={<StaffDashboard />} />
          <Route path="/dashboard/staff/reports/:id" element={<StaffReportDetail />} />
          <Route path="/dashboard/user" element={<UserDashboard />} />
          <Route path="/dashboard/user/reports/:id" element={<UserReportDetail />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      <ChatBot />
    </div>
  );
}
