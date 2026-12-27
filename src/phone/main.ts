import { mount } from 'svelte'
import '@fontsource-variable/hanken-grotesk'
import '@fontsource-variable/jetbrains-mono'
import '../tokens.css'
import Phone from './Phone.svelte'

export default mount(Phone, { target: document.getElementById('app')! })
