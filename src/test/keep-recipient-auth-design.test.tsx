import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KeepCustomerAuth } from "@/components/keep-customer-auth";
afterEach(cleanup);
const props={busy:false,email:"",password:"",name:"",onEmailChange:vi.fn(),onPasswordChange:vi.fn(),onNameChange:vi.fn(),onToggleRegister:vi.fn(),onForgotPassword:vi.fn(),onSubmit:vi.fn()};
describe("recipient account entry",()=>{
 it("presents a Keep account welcome and puts guidance below account actions",()=>{
   render(<KeepCustomerAuth {...props} register={false} vault/>);
   expect(screen.getByRole("heading",{name:"Welcome to Keep."})).toBeInTheDocument();
   expect(screen.getByText(/A free account to save/)).toBeInTheDocument();
   const note=screen.getByRole("complementary",{name:"Account verification guidance"});
   const create=screen.getByRole("button",{name:"Create an account"});
   expect(create.compareDocumentPosition(note)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
   expect(note).toHaveTextContent("Confirm your email");
   expect(note).toHaveTextContent("tap your physical Keep Card again");
   fireEvent.click(create);
   expect(props.onToggleRegister).toHaveBeenCalled();
 });
 it("preserves the new account form and regular creator login",()=>{
   const {rerender}=render(<KeepCustomerAuth {...props} register vault/>);
   expect(screen.getByRole("heading",{name:"Create your account."})).toBeInTheDocument();
   expect(screen.getByLabelText("Your name")).toBeInTheDocument();
   expect(screen.getByRole("button",{name:"Create account"})).toBeEnabled();
   rerender(<KeepCustomerAuth {...props} register={false}/>);
   expect(screen.getByRole("heading",{name:"Welcome back"})).toBeInTheDocument();
   expect(screen.queryByRole("complementary",{name:"Account verification guidance"})).not.toBeInTheDocument();
 });
});
