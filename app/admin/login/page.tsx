import { LoginForm } from "@/components/admin/LoginForm";

export const metadata = { title: "Admin sign in" };

export default function LoginPage() {
  return (
    <main className="container">
      <div className="login">
        <LoginForm />
      </div>
    </main>
  );
}
