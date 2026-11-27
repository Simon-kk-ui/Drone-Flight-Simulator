export class RotorAudio {
  private context?: AudioContext;
  private gain?: GainNode;
  private motors: OscillatorNode[] = [];
  enabled = false;
  async toggle() {
    if (!this.context) {
      this.context = new AudioContext();
      this.gain = this.context.createGain(); this.gain.gain.value = 0;
      const filter = this.context.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 1700;
      this.gain.connect(filter); filter.connect(this.context.destination);
      for (let i = 0; i < 4; i++) {
        const motor = this.context.createOscillator(); motor.type = 'triangle'; motor.frequency.value = 95 + i * 3;
        motor.connect(this.gain); motor.start(); this.motors.push(motor);
      }
    }
    await this.context.resume(); this.enabled = !this.enabled; return this.enabled;
  }
  update(thrust: number, active: boolean) {
    if (!this.context || !this.gain) return;
    const time = this.context.currentTime;
    this.gain.gain.setTargetAtTime(this.enabled && active ? .012 + thrust * .017 : 0, time, .08);
    this.motors.forEach((motor, i) => motor.frequency.setTargetAtTime(88 + i * 3.7 + thrust * 110, time, .06));
  }
}
