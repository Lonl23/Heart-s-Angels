import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { DemoAuthProvider } from './mock/auth'
import DemoApp from './DemoApp'
import '../../src/index.css'

document.documentElement.setAttribute('data-theme', 'light')

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { err: null }
  }
  static getDerivedStateFromError(err) {
    return { err }
  }
  componentDidCatch(err, info) {
    console.error('Demo crash', err, info)
  }
  render() {
    if (this.state.err) {
      return (
        <pre style={{ padding: 16, color: '#a32d2d', whiteSpace: 'pre-wrap' }}>
          {String(this.state.err?.message || this.state.err)}
          {'\n\n'}
          {String(this.state.err?.stack || '')}
        </pre>
      )
    }
    return this.props.children
  }
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <BrowserRouter>
        <DemoAuthProvider>
          <DemoApp />
        </DemoAuthProvider>
      </BrowserRouter>
    </ErrorBoundary>
  </React.StrictMode>,
)
