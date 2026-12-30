import { Component } from 'react'
import { TriangleAlert, RotateCcw } from 'lucide-react'

// Catches render errors so one broken view never leaves a blank screen.
// A failed lazy-chunk download (common after a deploy, or on flaky mobile
// data) gets a "reload" suggestion instead of a generic error.

const CHUNK_ERROR = /Loading chunk|dynamically imported module|Importing a module script failed|Failed to fetch dynamically|error loading dynamically/i

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
    this.reset = this.reset.bind(this)
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    console.error('[ErrorBoundary]', error, info && info.componentStack)
  }

  componentDidUpdate(prevProps) {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) this.reset()
  }

  reset() {
    this.setState({ error: null })
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    const isChunk = CHUNK_ERROR.test(String((error && error.message) || error))
    return (
      <div className="error-screen" role="alert">
        <TriangleAlert size={32} />
        <h2>{isChunk ? 'Could not load this screen' : 'Something went wrong'}</h2>
        <p>
          {isChunk
            ? 'Your connection dropped or the app was just updated. Reloading usually fixes this.'
            : 'This part of the app hit an unexpected problem. Your music and account are safe.'}
        </p>
        <div className="error-screen__actions">
          <button className="btn btn-primary" onClick={() => window.location.reload()}>
            <RotateCcw size={14} /> Reload
          </button>
          {!isChunk && (
            <button className="btn btn-ghost" onClick={this.reset}>Try again</button>
          )}
        </div>
      </div>
    )
  }
}
