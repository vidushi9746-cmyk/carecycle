import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { lazy, Suspense } from "react";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import { Loader2 } from "lucide-react";

const Landing = lazy(() => import("./pages/Landing"));
const Demo = lazy(() => import("./pages/demo/Demo"));
const AppHome = lazy(() => import("./pages/AppHome"));
const PatientForm = lazy(() => import("./pages/PatientForm"));
const PatientPages = lazy(() => import("./pages/PatientPages"));
const Alerts = lazy(() => import("./pages/Alerts"));
const SettingsPage = lazy(() => import("./pages/Settings"));
const Status = lazy(() => import("./pages/Status"));
const Join = lazy(() => import("./pages/Join"));
const Login = lazy(() => import("./pages/Login"));

function Fallback() {
  return (
    <div className="grid min-h-screen place-items-center">
      <Loader2 className="h-6 w-6 animate-spin text-primary" />
    </div>
  );
}

function Router() {
  return (
    <Suspense fallback={<Fallback />}>
      <Switch>
        <Route path="/" component={Landing} />
        <Route path="/demo" component={Demo} />
        <Route path="/login" component={Login} />
        <Route path="/app" component={AppHome} />
        <Route path="/new" component={PatientForm} />
        <Route path="/join/:token" component={Join} />
        <Route path="/alerts" component={Alerts} />
        <Route path="/settings" component={SettingsPage} />
        <Route path="/status/:token" component={Status} />
        <Route path="/p/:id" component={PatientPages} />
        <Route path="/p/:id/:section" component={PatientPages} />
        <Route path="/p/:id/:section/:sub" component={PatientPages} />
        <Route path="/404" component={NotFound} />
        <Route component={NotFound} />
      </Switch>
    </Suspense>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="light">
        <TooltipProvider>
          <Toaster position="top-center" />
          <Router />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
