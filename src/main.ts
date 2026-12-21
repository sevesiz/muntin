import { mount } from 'svelte'
import '@fontsource-variable/hanken-grotesk'
import '@fontsource-variable/jetbrains-mono'
import './tokens.css'
import App from './App.svelte'

export default mount(App, { target: document.getElementById('app')! })
