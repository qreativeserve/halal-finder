import { Component } from 'react';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error('Halal Finder runtime error:', error, info);
  }

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-dvh flex items-center justify-center bg-slate-50 p-6">
          <div className="max-w-sm w-full bg-white rounded-2xl border border-slate-200 shadow-lg p-6 text-center space-y-4">
            <img
              src="/logo.png"
              alt="Halal Finder"
              className="w-14 h-14 mx-auto object-contain"
            />
            <div className="space-y-1">
              <h1 className="text-lg font-extrabold text-slate-900">
                Terjadi kendala tak terduga
              </h1>
              <p className="text-xs text-slate-500">
                Something went wrong while loading Halal Finder. Please reload
                the app to continue.
              </p>
            </div>
            <button
              type="button"
              onClick={this.handleReload}
              className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold transition cursor-pointer"
            >
              Muat Ulang / Reload
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
