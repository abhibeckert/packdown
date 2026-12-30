/** A mutually exclusive segmented switch. Supports two or more labelled choices. */
class PackdownSwitch extends HTMLElement {
    static observedAttributes = ['value', 'name', 'disabled', 'label'];

    connectedCallback() { this.initialize(); }

    attributeChangedCallback() {
        if (this.input) this.update();
    }

    initialize() {
        if (this.input) return;
        this.setAttribute('role', 'radiogroup');
        this.input = document.createElement('input');
        this.input.type = 'hidden';
        this.buttons = [];
        this.append(this.input);
        this.addEventListener('keydown', event => this.navigate(event));
        this.update();
    }

    get options() { return (this.choices ?? []).map(choice => ({...choice})); }

    set options(choices) {
        this.initialize();
        const values = new Set();
        this.choices = Array.from(choices, choice => {
            const value = String(choice.value);
            if (values.has(value)) throw new TypeError('Switch choice values must be unique.');
            values.add(value);
            const icon = choice.icon;
            if (icon != null && !(icon instanceof SVGElement)) {
                throw new TypeError('Switch icons must be SVG elements.');
            }
            return {value, label: String(choice.label ?? value), disabled: Boolean(choice.disabled), ...(icon ? {icon} : {})};
        });
        for (const button of this.buttons) button.remove();
        this.buttons = this.choices.map(choice => {
            const button = document.createElement('button');
            button.type = 'button';
            button.setAttribute('role', 'radio');
            if (choice.icon) {
                const icon = choice.icon.cloneNode(true);
                icon.classList.add('packdown-switch-icon');
                icon.setAttribute('aria-hidden','true');
                icon.setAttribute('focusable','false');
                button.setAttribute('aria-label',choice.label);
                button.title = choice.label;
                button.append(icon);
            } else {
                button.textContent = choice.label;
            }
            button.value = choice.value;
            button.addEventListener('click', () => this.choose(choice.value));
            this.insertBefore(button, this.input);
            return button;
        });
        this.update();
    }

    get value() { return this.getAttribute('value') ?? ''; }
    set value(value) { this.setAttribute('value', String(value ?? '')); }
    get disabled() { return this.hasAttribute('disabled'); }
    set disabled(value) { this.toggleAttribute('disabled', Boolean(value)); }

    update() {
        const available = (this.choices ?? []).filter(choice => !choice.disabled);
        const empty = this.allowEmptySelection && this.value === '';
        if (this.choices && !empty && !available.some(choice => choice.value === this.value)) {
            const next = available[0]?.value ?? '';
            if (this.value !== next) {
                this.value = next;
                return;
            }
        }
        const label = this.getAttribute('label');
        if (label) this.setAttribute('aria-label', label);
        this.setAttribute('aria-disabled', String(this.disabled));
        this.input.name = this.getAttribute('name') || '';
        this.input.value = this.value;
        this.input.disabled = this.disabled || !available.length;
        this.buttons.forEach((button, index) => {
            const choice = this.choices[index];
            button.disabled = this.disabled || choice.disabled;
            button.setAttribute('aria-checked', String(!choice.disabled && choice.value === this.value));
            const tabStop = empty ? choice === available[0] : choice.value === this.value;
            button.tabIndex = button.disabled || !tabStop ? -1 : 0;
        });
    }

    choose(value) {
        if (this.disabled || !this.choices?.some(choice => choice.value === value && !choice.disabled) || this.buttons.find(button => button.value === value)?.inert) return;
        if (value === this.value && !this.allowEmptySelection) return;
        this.value = value === this.value ? '' : value;
        this.dispatchEvent(new Event('input', {bubbles: true}));
        this.dispatchEvent(new Event('change', {bubbles: true}));
    }

    navigate(event) {
        if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key) || this.disabled) return;
        const enabled = this.buttons.filter(button => !button.disabled && !button.inert);
        if (!enabled.length) return;
        event.preventDefault();
        const index = enabled.findIndex(button => button.value === this.value);
        let next;
        if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = enabled.length - 1;
        else next = (index + (['ArrowRight','ArrowDown'].includes(event.key) ? 1 : -1) + enabled.length) % enabled.length;
        if (enabled[next].value !== this.value) this.choose(enabled[next].value);
        enabled[next].focus();
    }
}

customElements.define('packdown-switch', PackdownSwitch);
